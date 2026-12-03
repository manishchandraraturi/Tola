import { NextResponse } from "next/server";
import { db } from "@/lib/db";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// P10-06b: liveness/readiness probe for the deploy platform. It touches the
// database on purpose — an app that answers HTTP but cannot query is not up.
// The failure body carries no error detail, so it cannot leak a connection
// string or driver message.
export async function GET() {
  try {
    await db.$queryRaw`SELECT 1`;
    return NextResponse.json({
      ok: true,
      db: "up",
      time: new Date().toISOString(),
    });
  } catch {
    return NextResponse.json({ ok: false, db: "down" }, { status: 503 });
  }
}
