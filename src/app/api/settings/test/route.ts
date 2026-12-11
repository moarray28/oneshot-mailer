import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getSessionOwner } from "@/lib/auth";
import {
  buildLockedFromHeader,
  createOwnerTransporter,
  plainTextToHtml,
  sanitizeHeader,
} from "@/lib/mailer";
import {
  checkRecipientDomain,
  parseAndValidateEmail,
} from "@/lib/domain-check";

const testSchema = z.object({
  email: z.string().min(3),
});

export async function POST(req: NextRequest) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = testSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Valid recipient email is required." },
      { status: 400 }
    );
  }

  const emailCheck = parseAndValidateEmail(parsed.data.email);
  if (!emailCheck.valid) {
    return NextResponse.json(
      { error: emailCheck.reason || "Invalid email syntax." },
      { status: 400 }
    );
  }

  const domainCheck = await checkRecipientDomain(emailCheck.domain);
  if (!domainCheck.ok) {
    return NextResponse.json(
      {
        error: domainCheck.reason || "Recipient domain failed MX/DNS check.",
        isDomainIssue: true,
      },
      { status: 400 }
    );
  }

  const transporter = createOwnerTransporter(owner, false);
  try {
    const text = `Hello!\n\nThis is a test email from OneShot Mailer.\nSender locked to: ${owner.email} (domain: ${owner.lockedDomain}).\n\nEverything is configured and working properly.`;
    const info = await transporter.sendMail({
      from: buildLockedFromHeader(owner),
      to: sanitizeHeader(emailCheck.normalized),
      subject: sanitizeHeader("OneShot Mailer — SMTP Test Email"),
      text,
      html: plainTextToHtml(text),
    });

    return NextResponse.json({
      ok: true,
      messageId: info.messageId,
      response: info.response,
    });
  } catch (err) {
    return NextResponse.json(
      {
        error: `Failed to send test email: ${(err as Error)?.message || "SMTP error"}`,
      },
      { status: 500 }
    );
  } finally {
    transporter.close();
  }
}
