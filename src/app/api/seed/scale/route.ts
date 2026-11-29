import { NextResponse } from "next/server";
import { requireJeweller } from "@/lib/auth";
import { seedScale } from "@/lib/tola";

export const dynamic = "force-dynamic";

// P7-02: the scale seed, as a route rather than an npm script — the repo has no
// tsx/ts-node, and installing one just to run a seed is not worth a dependency.
// It only adds rows; the five demo slips stay where they are.
export async function POST(req: Request) {
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  const result = await seedScale();
  return NextResponse.json({
    ok: true,
    ...result,
    summary: result.skipped
      ? `Nothing added. ${result.reason ?? ""}`.trim()
      : `Added ${result.karigars} karigars and ${result.slips} slips to ${result.jewellerName}.`,
  });
}
