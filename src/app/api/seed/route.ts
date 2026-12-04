import { NextResponse } from "next/server";
import { reseed } from "@/lib/tola";
import { getActor } from "@/lib/auth";
import { requireDemoReset } from "@/lib/demo-gate";

export const dynamic = "force-dynamic";

// P10-07: a demo reset needs the demo flag, the reset flag, a typed "RESET" in
// the body, and a jeweller session — and it only rebuilds the caller's shop.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const gate = await requireDemoReset(req, body, await getActor(req));
  if (gate instanceof NextResponse) return gate;

  await reseed(undefined, gate.jewellerId);
  return NextResponse.json({ ok: true });
}
