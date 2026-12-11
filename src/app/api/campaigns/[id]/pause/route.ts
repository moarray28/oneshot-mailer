import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(_req: NextRequest, context: Context) {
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

  await prisma.campaign.update({
    where: { id: campaign.id },
    data: { status: "PAUSED" },
  });

  return NextResponse.json({ ok: true, status: "PAUSED" });
}
