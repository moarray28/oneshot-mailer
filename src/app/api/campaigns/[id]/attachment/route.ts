import fs from "node:fs/promises";
import path from "node:path";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getSessionOwner } from "@/lib/auth";

type Context = {
  params: Promise<{ id: string }>;
};

const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10MB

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

  const formData = await req.formData();
  const file = formData.get("file");

  if (!file || !(file instanceof File)) {
    return NextResponse.json(
      { error: "Attachment file is required." },
      { status: 400 }
    );
  }

  if (file.size > MAX_ATTACHMENT_BYTES) {
    return NextResponse.json(
      { error: "Attachment exceeds 10MB limit." },
      { status: 400 }
    );
  }

  const safeName = path
    .basename(file.name)
    .replace(/[^a-zA-Z0-9._-]/g, "_");
  const uploadDir = path.join(process.cwd(), "uploads", campaign.id);
  await fs.mkdir(uploadDir, { recursive: true });

  const targetPath = path.join(uploadDir, safeName);
  const buffer = Buffer.from(await file.arrayBuffer());
  await fs.writeFile(targetPath, buffer);

  await prisma.campaign.update({
    where: { id: campaign.id },
    data: {
      attachmentPath: targetPath,
      attachmentName: file.name,
    },
  });

  return NextResponse.json({
    ok: true,
    attachmentName: file.name,
  });
}
