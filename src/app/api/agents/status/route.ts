import { NextRequest, NextResponse } from "next/server";

import { requireSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Reports which Lyzr agents are configured (booleans only — never the ids).
export async function GET(req: NextRequest) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  return NextResponse.json({
    fairwastage: !!process.env.LYZR_AGENT_ID,
    scribe: !!process.env.LYZR_AGENT_ID_SCRIBE,
    watcher: !!process.env.LYZR_AGENT_ID_WATCHER,
    settler: !!process.env.LYZR_AGENT_ID_SETTLER,
  });
}