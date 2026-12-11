import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";
import { startCampaignQueueWorker } from "@/lib/queue-worker";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(req: NextRequest, context: Context) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, ownerId: owner.id },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  const body = await req.json().catch(() => ({}));
  const includeDomainIssues = Boolean(body?.includeDomainIssues);

  const result = await prisma.emailQueueJob.updateMany({
    where: {
      campaignId: campaign.id,
      status: "FAILED",
      ...(includeDomainIssues ? {} : { isDomainIssue: false }),
    },
    data: {
      status: "QUEUED",
      isDomainIssue: false,
      failureReason: null,
      errorCode: null,
      smtpResponse: null,
      processedAt: null,
    },
  });

  if (result.count === 0) {
    return NextResponse.json(
      { error: "No eligible failed emails to retry." },
      { status: 400 }
    );
  }

  await prisma.campaign.update({
    where: { id: campaign.id },
    data: {
      summarySentAt: null,
      completedAt: null,
    },
  });

  const workerResult = await startCampaignQueueWorker(campaign.id, owner.id);

  return NextResponse.json({
    ok: true,
    requeued: result.count,
    ...workerResult,
  });
}
