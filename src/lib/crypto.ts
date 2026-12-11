import crypto from "node:crypto";

const ALGORITHM = "aes-256-gcm";
const IV_LENGTH = 12;

function getSecretKey(): Buffer {
  const rawSecret = process.env.APP_SECRET;
  if (!rawSecret || rawSecret.length < 16) {
    throw new Error(
      "APP_SECRET environment variable is missing or too short (min 16 chars)."
    );
  }
  return crypto.createHash("sha256").update(rawSecret).digest();
}

/**
 * Encrypts sensitive text (such as SMTP password) using AES-256-GCM.
 */
export function encryptSecret(plaintext: string): string {
  const key = getSecretKey();
  const iv = crypto.randomBytes(IV_LENGTH);
  const cipher = crypto.createCipheriv(ALGORITHM, key, iv);

  const encrypted = Buffer.concat([
    cipher.update(plaintext, "utf8"),
    cipher.final(),
  ]);
  const authTag = cipher.getAuthTag();

  return [
    iv.toString("base64url"),
    authTag.toString("base64url"),
    encrypted.toString("base64url"),
  ].join(".");
}

/**
 * Decrypts a secret produced by encryptSecret.
 */
export function decryptSecret(payload: string): string {
  const parts = payload.split(".");
  if (parts.length !== 3) {
    throw new Error("Invalid encrypted secret format.");
  }

  const [ivB64, tagB64, dataB64] = parts;
  const key = getSecretKey();
  const iv = Buffer.from(ivB64, "base64url");
  const authTag = Buffer.from(tagB64, "base64url");
  const encrypted = Buffer.from(dataB64, "base64url");

  const decipher = crypto.createDecipheriv(ALGORITHM, key, iv);
  decipher.setAuthTag(authTag);

  return Buffer.concat([decipher.update(encrypted), decipher.final()]).toString(
    "utf8"
  );
}

/**
 * Signs a session payload with HMAC-SHA256.
 */
export function signSessionPayload(payload: object): string {
  const key = getSecretKey();
  const body = Buffer.from(JSON.stringify(payload), "utf8").toString(
    "base64url"
  );
  const sig = crypto
    .createHmac("sha256", key)
    .update(body)
    .digest("base64url");
  return `${body}.${sig}`;
}

/**
 * Verifies an HMAC-SHA256 signed session token and returns the parsed payload.
 */
export function verifySessionToken<T>(token: string): T | null {
  try {
    const parts = token.split(".");
    if (parts.length !== 2) return null;

    const [body, sig] = parts;
    const key = getSecretKey();
    const expectedSig = crypto
      .createHmac("sha256", key)
      .update(body)
      .digest("base64url");

    const sigBuf = Buffer.from(sig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");
    if (
      sigBuf.length !== expectedBuf.length ||
      !crypto.timingSafeEqual(sigBuf, expectedBuf)
    ) {
      return null;
    }

    return JSON.parse(Buffer.from(body, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
