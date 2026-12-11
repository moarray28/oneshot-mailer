import { NextResponse } from "next/server";
import { getSessionOwner } from "@/lib/auth";

export async function GET() {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  return NextResponse.json({
    id: owner.id,
    email: owner.email,
    senderName: owner.senderName,
    lockedDomain: owner.lockedDomain,
    smtpHost: owner.smtpHost,
    smtpPort: owner.smtpPort,
    smtpSecure: owner.smtpSecure,
  });
}
