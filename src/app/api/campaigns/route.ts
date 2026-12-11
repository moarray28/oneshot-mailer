import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";

const createCampaignSchema = z.object({
  name: z.string().min(1, "Campaign name is required").max(160),
  subject: z.string().min(1, "Subject is required").max(300),
  body: z.string().min(1, "Email body is required"),
  delayMs: z.coerce.number().int().min(0).max(60000).optional(),
});

export async function GET() {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const campaigns = await prisma.campaign.findMany({
    where: { ownerId: owner.id },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json(campaigns);
}

export async function POST(req: NextRequest) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const json = await req.json();
  const parsed = createCampaignSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid campaign data." },
      { status: 400 }
    );
  }

  const campaign = await prisma.campaign.create({
    data: {
      ownerId: owner.id,
      name: parsed.data.name.trim(),
      subject: parsed.data.subject.trim(),
      body: parsed.data.body,
      delayMs: parsed.data.delayMs ?? 2500,
      status: "DRAFT",
    },
  });

  return NextResponse.json(campaign, { status: 201 });
}
