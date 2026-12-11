import { prisma } from "@/lib/prisma";
import {
  buildLockedFromHeader,
  createOwnerTransporter,
  sanitizeHeader,
} from "@/lib/mailer";

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Sends a comprehensive summary ("comprise") email to the owner after a campaign queue finishes.
 * Any failed recipients caused by domain issues are marked in RED.
 */
export async function sendCampaignSummaryEmail(
  campaignId: string
): Promise<boolean> {
  const campaign = await prisma.campaign.findUnique({
    where: { id: campaignId },
    include: {
      owner: true,
      jobs: {
        orderBy: { queuedAt: "asc" },
      },
    },
  });

  if (!campaign || campaign.summarySentAt) {
    return false;
  }

  const sentJobs = campaign.jobs.filter((j) => j.status === "SENT");
  const failedJobs = campaign.jobs.filter((j) => j.status === "FAILED");
  const domainIssueJobs = failedJobs.filter((j) => j.isDomainIssue);
  const total = campaign.jobs.length;

  const failedRowsHtml =
    failedJobs.length === 0
      ? `<p style="color:#16a34a;font-weight:600;">No failed emails! All queued recipients were delivered.</p>`
      : `
      <table style="width:100%;border-collapse:collapse;margin-top:12px;font-size:13px;">
        <thead>
          <tr style="background:#f3f4f6;text-align:left;">
            <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Recipient</th>
            <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Company</th>
            <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Issue Type</th>
            <th style="padding:10px;border-bottom:1px solid #e5e7eb;">Reason</th>
          </tr>
        </thead>
        <tbody>
          ${failedJobs
            .map((job) => {
              const isDomain = job.isDomainIssue;
              const rowStyle = isDomain
                ? "background-color:#fef2f2;color:#b91c1c;border-left:4px solid #dc2626;"
                : "background-color:#ffffff;color:#374151;border-left:4px solid #f59e0b;";
              const badgeHtml = isDomain
                ? `<span style="display:inline-block;background:#dc2626;color:#ffffff;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:700;">DOMAIN ISSUE</span>`
                : `<span style="display:inline-block;background:#fef3c7;color:#92400e;padding:2px 8px;border-radius:999px;font-size:11px;font-weight:600;">DELIVERY ERROR</span>`;

              return `
                <tr style="${rowStyle}">
                  <td style="padding:10px;border-bottom:1px solid #e5e7eb;">
                    <strong style="${isDomain ? "color:#dc2626;" : ""}">${escapeHtml(job.recipientEmail)}</strong>
                    ${job.recipientName ? `<br /><span style="font-size:12px;opacity:0.85;">${escapeHtml(job.recipientName)}</span>` : ""}
                  </td>
                  <td style="padding:10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(job.company || "-")}</td>
                  <td style="padding:10px;border-bottom:1px solid #e5e7eb;">${badgeHtml}</td>
                  <td style="padding:10px;border-bottom:1px solid #e5e7eb;">${escapeHtml(job.failureReason || job.errorCode || "Failed to send")}</td>
                </tr>
              `;
            })
            .join("")}
        </tbody>
      </table>
    `;

  const sentRowsHtml =
    sentJobs.length === 0
      ? `<p style="color:#6b7280;">No emails were sent successfully in this run.</p>`
      : `
      <ul style="padding-left:18px;margin-top:10px;font-size:13px;color:#374151;line-height:1.7;">
        ${sentJobs
          .map(
            (job) =>
              `<li><strong>${escapeHtml(job.recipientEmail)}</strong>${
                job.recipientName ? ` (${escapeHtml(job.recipientName)})` : ""
              }${job.company ? ` — ${escapeHtml(job.company)}` : ""}</li>`
          )
          .join("")}
      </ul>
    `;

  const html = `
  <div style="font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Arial,sans-serif;max-width:760px;margin:0 auto;padding:24px;background:#fafbf8;color:#1f2937;">
    <div style="background:#ffffff;border:1px solid #e5e7eb;border-radius:16px;padding:28px;">
      <h1 style="margin:0 0 6px 0;font-size:22px;color:#111827;">
        Campaign Summary: ${escapeHtml(campaign.name)}
      </h1>
      <p style="margin:0 0 20px 0;font-size:14px;color:#6b7280;">
        Your automated mail queue has finished processing.
      </p>

      <table style="width:100%;border-collapse:separate;border-spacing:10px 0;margin:0 -10px 24px -10px;">
        <tr>
          <td style="background:#f3f4f6;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:12px;color:#6b7280;">Total Queued</div>
            <div style="font-size:24px;font-weight:700;color:#111827;">${total}</div>
          </td>
          <td style="background:#ecfdf5;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:12px;color:#065f46;">Successful</div>
            <div style="font-size:24px;font-weight:700;color:#059669;">${sentJobs.length}</div>
          </td>
          <td style="background:#fffbeb;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:12px;color:#92400e;">Total Failed</div>
            <div style="font-size:24px;font-weight:700;color:#d97706;">${failedJobs.length}</div>
          </td>
          <td style="background:#fef2f2;border:1px solid #fecaca;border-radius:12px;padding:14px;text-align:center;">
            <div style="font-size:12px;color:#991b1b;font-weight:600;">Domain Issues (Red)</div>
            <div style="font-size:24px;font-weight:700;color:#dc2626;">${domainIssueJobs.length}</div>
          </td>
        </tr>
      </table>

      <h2 style="font-size:16px;margin:24px 0 8px 0;color:#111827;">
        Failed Emails (${failedJobs.length})
      </h2>
      ${failedRowsHtml}

      <h2 style="font-size:16px;margin:28px 0 8px 0;color:#111827;">
        Successful Emails (${sentJobs.length})
      </h2>
      ${sentRowsHtml}
    </div>
  </div>
  `;

  const textLines = [
    `Campaign Summary: ${campaign.name}`,
    `Total Queued: ${total}`,
    `Successful: ${sentJobs.length}`,
    `Failed: ${failedJobs.length} (Domain Issues: ${domainIssueJobs.length})`,
    "",
    "--- FAILED EMAILS ---",
    ...(failedJobs.length === 0
      ? ["None"]
      : failedJobs.map(
          (j) =>
            `${j.isDomainIssue ? "[RED - DOMAIN ISSUE] " : "[FAILED] "}${j.recipientEmail} (${j.company || "-"}) -> ${j.failureReason || j.errorCode || "Error"}`
        )),
    "",
    "--- SUCCESSFUL EMAILS ---",
    ...(sentJobs.length === 0
      ? ["None"]
      : sentJobs.map((j) => `- ${j.recipientEmail} (${j.recipientName || "-"})`)),
  ];

  const transporter = createOwnerTransporter(campaign.owner, false);

  try {
    await transporter.sendMail({
      from: buildLockedFromHeader(campaign.owner),
      to: campaign.owner.email,
      subject: sanitizeHeader(
        `[OneShot Summary] ${campaign.name}: ${sentJobs.length} Sent, ${failedJobs.length} Failed`
      ),
      text: textLines.join("\n"),
      html,
    });

    await prisma.campaign.update({
      where: { id: campaign.id },
      data: { summarySentAt: new Date() },
    });

    return true;
  } finally {
    transporter.close();
  }
}
