import { NextRequest, NextResponse } from "next/server";
import { getSessionOwner } from "@/lib/auth";
import { startCampaignQueueWorker } from "@/lib/queue-worker";

type Context = {
  params: Promise<{ id: string }>;
};

export async function POST(_req: NextRequest, context: Context) {
  const owner = await getSessionOwner();
  if (!owner) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;

  try {
    const result = await startCampaignQueueWorker(id, owner.id);
    return NextResponse.json(result);
  } catch (err) {
    return NextResponse.json(
      { error: (err as Error)?.message || "Unable to start queue." },
      { status: 400 }
    );
  }
}
