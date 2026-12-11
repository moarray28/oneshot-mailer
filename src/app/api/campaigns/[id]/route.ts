import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";

type Context = {
  params: Promise<{ id: string }>;
};

export async function GET(_req: NextRequest, context: Context) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const campaign = await prisma.campaign.findFirst({
    where: { id, ownerId: owner.id },
    include: {
      jobs: {
        orderBy: { queuedAt: "asc" },
      },
    },
  });

  if (!campaign) {
    return NextResponse.json({ error: "Campaign not found" }, { status: 404 });
  }

  return NextResponse.json({
    ...campaign,
    ownerEmail: owner.email,
  });
}

export async function DELETE(_req: NextRequest, context: Context) {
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

  if (campaign.status === "SENDING") {
    return NextResponse.json(
      { error: "Pause the campaign before deleting it." },
      { status: 409 }
    );
  }

  await prisma.campaign.delete({
    where: { id: campaign.id },
  });

  return NextResponse.json({ ok: true });
}
