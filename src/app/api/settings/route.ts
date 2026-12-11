import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clearSessionCookie, getSessionOwner } from "@/lib/auth";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import { verifySmtpCredentials } from "@/lib/mailer";

const updateSettingsSchema = z.object({
  senderName: z.string().max(100).optional(),
  password: z.string().optional(),
  smtpHost: z.string().min(1).max(255).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = updateSettingsSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid settings payload." },
      { status: 400 }
    );
  }

  const nextHost = parsed.data.smtpHost?.trim() || owner.smtpHost;
  const nextPort = parsed.data.smtpPort || owner.smtpPort;
  const nextSecure =
    typeof parsed.data.smtpSecure === "boolean"
      ? parsed.data.smtpSecure
      : owner.smtpSecure;

  const plainPass =
    parsed.data.password && parsed.data.password.trim().length > 0
      ? parsed.data.password
      : decryptSecret(owner.encryptedPass);

  try {
    await verifySmtpCredentials({
      email: owner.email,
      password: plainPass,
      host: nextHost,
      port: nextPort,
      secure: nextSecure,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `SMTP verification failed: ${(err as Error)?.message || "Invalid credentials or host"}`,
      },
      { status: 400 }
    );
  }

  const updated = await prisma.ownerAccount.update({
    where: { id: owner.id },
    data: {
      senderName:
        parsed.data.senderName !== undefined
          ? parsed.data.senderName.trim()
          : owner.senderName,
      smtpHost: nextHost,
      smtpPort: nextPort,
      smtpSecure: nextSecure,
      encryptedPass: encryptSecret(plainPass),
    },
  });

  return NextResponse.json({
    ok: true,
    owner: {
      id: updated.id,
      email: updated.email,
      senderName: updated.senderName,
      lockedDomain: updated.lockedDomain,
      smtpHost: updated.smtpHost,
      smtpPort: updated.smtpPort,
      smtpSecure: updated.smtpSecure,
    },
  });
}

export async function DELETE() {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  await prisma.ownerAccount.delete({
    where: { id: owner.id },
  });

  const res = NextResponse.json({ ok: true });
  return clearSessionCookie(res);
}
