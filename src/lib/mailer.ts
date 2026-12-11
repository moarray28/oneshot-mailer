import nodemailer from "nodemailer";
import type { OwnerAccount } from "@prisma/client";
import { decryptSecret } from "@/lib/crypto";

export interface SmtpConfig {
  host: string;
  port: number;
  secure: boolean;
}

/**
 * Infers sensible SMTP defaults from the owner's email domain when not explicitly provided.
 */
export function inferSmtpConfig(
  email: string,
  overrides?: { host?: string; port?: number; secure?: boolean }
): SmtpConfig {
  const domain = email.trim().toLowerCase().split("@")[1] || "";

  let defaultHost = `smtp.${domain}`;
  let defaultPort = 587;
  let defaultSecure = false;

  if (domain === "gmail.com" || domain === "googlemail.com") {
    defaultHost = "smtp.gmail.com";
    defaultPort = 587;
    defaultSecure = false;
  } else if (
    domain === "outlook.com" ||
    domain === "hotmail.com" ||
    domain === "live.com"
  ) {
    defaultHost = "smtp-mail.outlook.com";
    defaultPort = 587;
    defaultSecure = false;
  } else if (domain === "yahoo.com") {
    defaultHost = "smtp.mail.yahoo.com";
    defaultPort = 465;
    defaultSecure = true;
  } else if (domain === "zoho.com" || domain === "zoho.in") {
    defaultHost = "smtp.zoho.com";
    defaultPort = 465;
    defaultSecure = true;
  }

  const host = overrides?.host?.trim() || defaultHost;
  const port = overrides?.port || defaultPort;
  const secure =
    typeof overrides?.secure === "boolean"
      ? overrides.secure
      : port === 465
        ? true
        : defaultSecure;

  return { host, port, secure };
}

/**
 * Verifies SMTP login credentials directly against the mail server before allowing login.
 */
export async function verifySmtpCredentials(params: {
  email: string;
  password: string;
  host: string;
  port: number;
  secure: boolean;
}): Promise<void> {
  const transporter = nodemailer.createTransport({
    host: params.host,
    port: params.port,
    secure: params.secure,
    auth: {
      user: params.email,
      pass: params.password,
    },
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 15000,
  });

  await transporter.verify();
  transporter.close();
}

/**
 * Creates a Nodemailer transporter bound exclusively to the authenticated owner's credentials.
 */
export function createOwnerTransporter(
  owner: OwnerAccount,
  pooled = false
): nodemailer.Transporter {
  const password = decryptSecret(owner.encryptedPass);

  if (pooled) {
    return nodemailer.createTransport({
      pool: true,
      maxConnections: 1,
      maxMessages: 100,
      host: owner.smtpHost,
      port: owner.smtpPort,
      secure: owner.smtpSecure,
      auth: {
        user: owner.email,
        pass: password,
      },
      connectionTimeout: 15000,
      greetingTimeout: 15000,
      socketTimeout: 30000,
    });
  }

  return nodemailer.createTransport({
    host: owner.smtpHost,
    port: owner.smtpPort,
    secure: owner.smtpSecure,
    auth: {
      user: owner.email,
      pass: password,
    },
    connectionTimeout: 15000,
    greetingTimeout: 15000,
    socketTimeout: 30000,
  });
}

/**
 * Strips CR/LF characters to prevent SMTP header injection.
 */
export function sanitizeHeader(value: string): string {
  return value.replace(/[\r\n]+/g, " ").trim();
}

/**
 * Builds a strictly locked `From` header using ONLY the owner's verified email & domain.
 * Prevents any third party or caller from spoofing another sender/domain.
 */
export function buildLockedFromHeader(owner: OwnerAccount): string {
  const emailDomain = owner.email.toLowerCase().split("@")[1];
  if (!emailDomain || emailDomain !== owner.lockedDomain.toLowerCase()) {
    throw new Error(
      "Sender domain mismatch: outgoing mail blocked by single-owner domain lock."
    );
  }

  const safeEmail = sanitizeHeader(owner.email);
  const safeName = sanitizeHeader(owner.senderName || "");

  return safeName ? `"${safeName.replace(/"/g, "'")}" <${safeEmail}>` : safeEmail;
}

/**
 * Renders {{name}}, {{company}}, {{email}}, and any extra CSV columns case-insensitively.
 */
export function renderEmailTemplate(
  template: string,
  vars: Record<string, string>
): string {
  const lowerMap: Record<string, string> = {};
  for (const [k, v] of Object.entries(vars)) {
    lowerMap[k.trim().toLowerCase()] = v ?? "";
  }

  return template.replace(/\{\{\s*([a-zA-Z0-9_.-]+)\s*\}\}/g, (_, key) => {
    const val = lowerMap[String(key).toLowerCase()];
    return val !== undefined ? val : "";
  });
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/**
 * Safely converts plain-text email body into clean HTML paragraphs.
 */
export function plainTextToHtml(text: string): string {
  const escaped = escapeHtml(text);
  const htmlLines = escaped.replace(/\r?\n/g, "<br />");
  return `<div style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Arial, sans-serif; font-size: 14px; line-height: 1.6; color: #1f2937;">${htmlLines}</div>`;
}
