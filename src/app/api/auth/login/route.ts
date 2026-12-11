import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { encryptSecret } from "@/lib/crypto";
import { attachSessionCookie, checkSingleOwnerLock } from "@/lib/auth";
import { inferSmtpConfig, verifySmtpCredentials } from "@/lib/mailer";
import { parseAndValidateEmail } from "@/lib/domain-check";

const loginSchema = z.object({
  email: z.string().min(3),
  password: z.string().min(1, "Password or App Password is required"),
  senderName: z.string().max(100).optional(),
  smtpHost: z.string().max(255).optional(),
  smtpPort: z.coerce.number().int().min(1).max(65535).optional(),
  smtpSecure: z.boolean().optional(),
});

export async function POST(req: NextRequest) {
  try {
    const body = await req.json();
    const parsed = loginSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid login input." },
        { status: 400 }
      );
    }

    const emailCheck = parseAndValidateEmail(parsed.data.email);
    if (!emailCheck.valid) {
      return NextResponse.json(
        { error: emailCheck.reason || "Invalid email address." },
        { status: 400 }
      );
    }

    const lockResult = await checkSingleOwnerLock(emailCheck.normalized);
    if (!lockResult.allowed) {
      return NextResponse.json(
        { error: lockResult.reason },
        { status: 403 }
      );
    }

    const smtp = inferSmtpConfig(emailCheck.normalized, {
      host: parsed.data.smtpHost,
      port: parsed.data.smtpPort,
      secure: parsed.data.smtpSecure,
    });

    try {
      await verifySmtpCredentials({
        email: emailCheck.normalized,
        password: parsed.data.password,
        host: smtp.host,
        port: smtp.port,
        secure: smtp.secure,
      });
    } catch (smtpErr) {
      const msg =
        (smtpErr as Error)?.message || "SMTP authentication failed.";
      return NextResponse.json(
        {
          error: `SMTP login failed (${smtp.host}:${smtp.port}): ${msg}. If using Gmail, use a 16-character App Password.`,
        },
        { status: 401 }
      );
    }

    const encryptedPass = encryptSecret(parsed.data.password);

    const owner = await prisma.ownerAccount.upsert({
      where: { email: emailCheck.normalized },
      update: {
        senderName: parsed.data.senderName?.trim() ?? "",
        smtpHost: smtp.host,
        smtpPort: smtp.port,
        smtpSecure: smtp.secure,
        encryptedPass,
        lockedDomain: emailCheck.domain,
      },
      create: {
        email: emailCheck.normalized,
        senderName: parsed.data.senderName?.trim() ?? "",
        smtpHost: smtp.host,
        smtpPort: smtp.port,
        smtpSecure: smtp.secure,
        encryptedPass,
        lockedDomain: emailCheck.domain,
      },
    });

    const res = NextResponse.json({
      ok: true,
      owner: {
        id: owner.id,
        email: owner.email,
        senderName: owner.senderName,
        lockedDomain: owner.lockedDomain,
        smtpHost: owner.smtpHost,
        smtpPort: owner.smtpPort,
        smtpSecure: owner.smtpSecure,
      },
    });

    return attachSessionCookie(res, owner.id, owner.email);
  } catch (err) {
    console.error("[POST /api/auth/login]", err);
    return NextResponse.json(
      { error: "Unable to complete login." },
      { status: 500 }
    );
  }
}
