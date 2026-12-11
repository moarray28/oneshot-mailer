import fs from "node:fs";
import path from "node:path";
import { prisma } from "@/lib/prisma";
import {
  buildLockedFromHeader,
  createOwnerTransporter,
  plainTextToHtml,
  sanitizeHeader,
} from "@/lib/mailer";
import {
  checkRecipientDomain,
  classifySmtpError,
  parseAndValidateEmail,
} from "@/lib/domain-check";
import { sendCampaignSummaryEmail } from "@/lib/summary-mailer";

declare global {
  var __oneshotActiveWorkers: Set<string> | undefined;
}

const activeWorkers =
  globalThis.__oneshotActiveWorkers ?? new Set<string>();
globalThis.__oneshotActiveWorkers = activeWorkers;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function refreshCampaignCounters(campaignId: string) {
  const [totalQueued, sentCount, failedCount, domainIssueCount] =
    await Promise.all([
      prisma.emailQueueJob.count({ where: { campaignId } }),
      prisma.emailQueueJob.count({ where: { campaignId, status: "SENT" } }),
      prisma.emailQueueJob.count({ where: { campaignId, status: "FAILED" } }),
      prisma.emailQueueJob.count({
        where: { campaignId, status: "FAILED", isDomainIssue: true },
      }),
    ]);

  await prisma.campaign.update({
    where: { id: campaignId },
    data: {
      totalQueued,
      sentCount,
      failedCount,
      domainIssueCount,
    },
  });
}

/**
 * Starts or resumes the persistent SQLite-backed queue worker for a campaign.
 */
export async function startCampaignQueueWorker(
  campaignId: string,
  ownerId: string
): Promise<{ started: boolean; message: string }> {
  const campaign = await prisma.campaign.findFirst({
    where: { id: campaignId, ownerId },
  });

  if (!campaign) {
    throw new Error("Campaign not found.");
  }

  // Recover any jobs left in PROCESSING state from an unexpected restart
  await prisma.emailQueueJob.updateMany({
    where: { campaignId, status: "PROCESSING" },
    data: { status: "QUEUED" },
  });

  const pendingCount = await prisma.emailQueueJob.count({
    where: { campaignId, status: "QUEUED" },
  });

  if (pendingCount === 0) {
    return {
      started: false,
      message: "No queued emails remaining to send.",
    };
  }

  await prisma.campaign.update({
    where: { id: campaignId },
    data: { status: "SENDING" },
  });

  if (activeWorkers.has(campaignId)) {
    return {
      started: true,
      message: "Queue worker is already running for this campaign.",
    };
  }

  activeWorkers.add(campaignId);

  // Run asynchronously in the background so the HTTP request returns immediately
  void processCampaignQueue(campaignId).finally(() => {
    activeWorkers.delete(campaignId);
  });

  return {
    started: true,
    message: `Started sending ${pendingCount} queued email(s).`,
  };
}

async function processCampaignQueue(campaignId: string): Promise<void> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: { owner: true },
  });

  if (!campaign) return;

  const transporter = createOwnerTransporter(campaign.owner, true);
  const fromHeader = buildLockedFromHeader(campaign.owner);

  const hasAttachment =
    Boolean(campaign.attachmentPath) &&
    fs.existsSync(campaign.attachmentPath as string);

  const attachments = hasAttachment
    ? [
        {
          filename:
            campaign.attachmentName ||
            path.basename(campaign.attachmentPath as string),
          path: campaign.attachmentPath as string,
        },
      ]
    : undefined;

  try {
    while (true) {
      // Re-check campaign status before each job so Pause takes effect immediately
      const freshCampaign = await prisma.campaign.findUnique({
        where: { id: campaignId },
        select: { status: true, delayMs: true },
      });

      if (!freshCampaign || freshCampaign.status !== "SENDING") {
        break;
      }

      const nextJob = await prisma.emailQueueJob.findFirst({
        where: { campaignId, status: "QUEUED" },
        orderBy: { queuedAt: "asc" },
      });

      if (!nextJob) {
        await prisma.campaign.update({
          where: { id: campaignId },
          data: {
            status: "COMPLETED",
            completedAt: new Date(),
          },
        });
        await refreshCampaignCounters(campaignId);

        // Send comprehensive summary email after completion
        try {
          await sendCampaignSummaryEmail(campaignId);
        } catch (summaryErr) {
          console.error(
            `[QueueWorker] Failed to send summary email for ${campaignId}:`,
            summaryErr
          );
        }
        break;
      }

      await prisma.emailQueueJob.update({
        where: { id: nextJob.id },
        data: {
          status: "PROCESSING",
          attempts: { increment: 1 },
        },
      });

      const parsedEmail = parseAndValidateEmail(nextJob.recipientEmail);
      if (!parsedEmail.valid) {
        await prisma.emailQueueJob.update({
          where: { id: nextJob.id },
          data: {
            status: "FAILED",
            isDomainIssue: true,
            errorCode: "INVALID_EMAIL_DOMAIN",
            failureReason: parsedEmail.reason || "Invalid email syntax/domain.",
            processedAt: new Date(),
          },
        });
        await refreshCampaignCounters(campaignId);
        continue;
      }

      // Pre-send DNS/MX check to detect invalid or unreachable recipient domains
      const domainCheck = await checkRecipientDomain(parsedEmail.domain);
      if (!domainCheck.ok) {
        await prisma.emailQueueJob.update({
          where: { id: nextJob.id },
          data: {
            status: "FAILED",
            isDomainIssue: domainCheck.isDomainIssue,
            errorCode: domainCheck.errorCode || "DOMAIN_DNS_ERROR",
            failureReason:
              domainCheck.reason ||
              `Domain "${parsedEmail.domain}" failed DNS/MX validation.`,
            processedAt: new Date(),
          },
        });
        await refreshCampaignCounters(campaignId);
        continue;
      }

      // Send via locked owner Nodemailer transporter
      try {
        const info = await transporter.sendMail({
          from: fromHeader,
          to: sanitizeHeader(parsedEmail.normalized),
          subject: sanitizeHeader(nextJob.renderedSubject),
          text: nextJob.renderedBody,
          html: plainTextToHtml(nextJob.renderedBody),
          attachments,
        });

        await prisma.emailQueueJob.update({
          where: { id: nextJob.id },
          data: {
            status: "SENT",
            isDomainIssue: false,
            messageId: info.messageId || null,
            smtpResponse: info.response || null,
            failureReason: null,
            errorCode: null,
            processedAt: new Date(),
          },
        });
      } catch (sendErr) {
        const classified = classifySmtpError(sendErr);
        await prisma.emailQueueJob.update({
          where: { id: nextJob.id },
          data: {
            status: "FAILED",
            isDomainIssue: classified.isDomainIssue,
            errorCode: classified.errorCode,
            failureReason: classified.reason,
            smtpResponse: classified.smtpResponse || null,
            processedAt: new Date(),
          },
        });
      }

      await refreshCampaignCounters(campaignId);

      if (freshCampaign.delayMs > 0) {
        await sleep(freshCampaign.delayMs);
      }
    }
  } catch (fatalErr) {
    console.error(`[QueueWorker] Fatal error for campaign ${campaignId}:`, fatalErr);
    await prisma.campaign.update({
      where: { id: campaignId },
      data: { status: "FAILED" },
    });
  } finally {
    transporter.close();
  }
}
