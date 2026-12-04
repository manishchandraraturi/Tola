import { NextResponse } from "next/server";
import { getActor } from "@/lib/auth";
import { seedScale } from "@/lib/tola";
import { requireDemoReset } from "@/lib/demo-gate";

export const dynamic = "force-dynamic";

// P7-02: the scale seed, as a route rather than an npm script — the repo has no
// tsx/ts-node, and installing one just to run a seed is not worth a dependency.
// It only adds rows; the five demo slips stay where they are.
// P10-07: same gate as /api/seed, and it only ever grows the caller's own shop.
export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const gate = await requireDemoReset(req, body, await getActor(req));
  if (gate instanceof NextResponse) return gate;

  const result = await seedScale(undefined, gate.jewellerId);
  return NextResponse.json({
    ok: true,
    ...result,
    summary: result.skipped
      ? `Nothing added. ${result.reason ?? ""}`.trim()
      : `Added ${result.karigars} karigars and ${result.slips} slips to ${result.jewellerName}.`,
  });
}
