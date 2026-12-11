import { notFound, redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";
import {
  CampaignWorkspace,
  type CampaignView,
} from "@/components/CampaignWorkspace";

export const dynamic = "force-dynamic";

type Props = {
  params: Promise<{ id: string }>;
};

export default async function CampaignDetailsPage({ params }: Props) {
  const owner = await getSessionOwner();
  if (!owner) {
    redirect("/login");
  }

  const { id } = await params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, ownerId: owner.id },
    include: {
      jobs: {
        orderBy: { queuedAt: "asc" },
      },
    },
  });

  if (!campaign) {
    notFound();
  }

  const initialCampaign: CampaignView = {
    id: campaign.id,
    name: campaign.name,
    subject: campaign.subject,
    body: campaign.body,
    attachmentName: campaign.attachmentName,
    status: campaign.status,
    delayMs: campaign.delayMs,
    totalQueued: campaign.totalQueued,
    sentCount: campaign.sentCount,
    failedCount: campaign.failedCount,
    domainIssueCount: campaign.domainIssueCount,
    summarySentAt: campaign.summarySentAt
      ? campaign.summarySentAt.toISOString()
      : null,
    completedAt: campaign.completedAt
      ? campaign.completedAt.toISOString()
      : null,
    createdAt: campaign.createdAt.toISOString(),
    ownerEmail: owner.email,
    jobs: campaign.jobs.map((j) => ({
      id: j.id,
      recipientName: j.recipientName,
      recipientEmail: j.recipientEmail,
      recipientDomain: j.recipientDomain,
      company: j.company,
      status: j.status,
      isDomainIssue: j.isDomainIssue,
      failureReason: j.failureReason,
      errorCode: j.errorCode,
      smtpResponse: j.smtpResponse,
      messageId: j.messageId,
      queuedAt: j.queuedAt.toISOString(),
      processedAt: j.processedAt ? j.processedAt.toISOString() : null,
    })),
  };

  return <CampaignWorkspace initialCampaign={initialCampaign} />;
}
