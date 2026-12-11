import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import type { OwnerAccount } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { signSessionPayload, verifySessionToken } from "@/lib/crypto";

export const SESSION_COOKIE_NAME = "oneshot_owner_session";
const SESSION_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 days

interface SessionPayload {
  ownerId: string;
  email: string;
  exp: number;
}

export function buildSessionToken(ownerId: string, email: string): string {
  const payload: SessionPayload = {
    ownerId,
    email: email.toLowerCase(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  return signSessionPayload(payload);
}

export function attachSessionCookie(
  res: NextResponse,
  ownerId: string,
  email: string
): NextResponse {
  const token = buildSessionToken(ownerId, email);
  res.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: Math.floor(SESSION_TTL_MS / 1000),
  });
  return res;
}

export function clearSessionCookie(res: NextResponse): NextResponse {
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 0,
  });
  return res;
}

/**
 * Resolves the authenticated owner account from the signed HttpOnly cookie.
 */
export async function getSessionOwner(): Promise<OwnerAccount | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const payload = verifySessionToken<SessionPayload>(token);
  if (!payload || !payload.ownerId || !payload.email) return null;
  if (typeof payload.exp !== "number" || Date.now() > payload.exp) return null;

  const envOwner = process.env.OWNER_EMAIL?.trim().toLowerCase();
  if (envOwner && payload.email.toLowerCase() !== envOwner) {
    return null;
  }

  const owner = await prisma.ownerAccount.findUnique({
    where: { id: payload.ownerId },
  });

  if (!owner || owner.email.toLowerCase() !== payload.email.toLowerCase()) {
    return null;
  }

  return owner;
}

/**
 * Enforces single-owner lock so others cannot hijack the app or send from your domain.
 */
export async function checkSingleOwnerLock(
  candidateEmail: string
): Promise<{ allowed: true } | { allowed: false; reason: string }> {
  const normalized = candidateEmail.trim().toLowerCase();
  const envOwner = process.env.OWNER_EMAIL?.trim().toLowerCase();

  if (envOwner && normalized !== envOwner) {
    return {
      allowed: false,
      reason: `Access denied. This mailer is locked to ${envOwner}.`,
    };
  }

  const existingOwners = await prisma.ownerAccount.findMany({
    take: 1,
  });

  if (existingOwners.length > 0) {
    const existing = existingOwners[0];
    if (existing.email.toLowerCase() !== normalized) {
      return {
        allowed: false,
        reason:
          "This OneShot Mailer instance is locked to the registered owner account. Sign in with the owner email or reset it from Settings while logged in.",
      };
    }
  }

  return { allowed: true };
}
