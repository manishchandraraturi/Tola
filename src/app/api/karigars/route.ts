import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireJeweller } from "@/lib/auth";
import { addKarigar, KARIGAR_PLAN_CAP, PROPOSED_PLAN_RUPEES } from "@/lib/tola";

export const dynamic = "force-dynamic";

// Karigar management (P4). The plan cap and price are the *proposed* numbers
// from Slide 11 and are labelled as proposed wherever they appear.
export async function GET(req: Request) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  // P10-03: the plan size is the shop's own roster, not the global table.
  const count =
    actor.role === "jeweller"
      ? await db.karigarLink.count({ where: { jewellerId: actor.jewellerId } })
      : await db.karigar.count();
  return NextResponse.json({
    count,
    cap: KARIGAR_PLAN_CAP,
    proposedPlan: PROPOSED_PLAN_RUPEES,
  });
}

export async function POST(req: NextRequest) {
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  const body = await req.json().catch(() => ({}));
  const result = await addKarigar(db, {
    name: String(body.name ?? ""),
    phone: String(body.phone ?? ""),
    speciality: String(body.speciality ?? ""),
    city: String(body.city ?? ""),
    // P10-03: link to the calling shop instead of creating a global row.
    jewellerId: actor.jewellerId,
  });

  if (!result.ok) {
    return NextResponse.json(
      { error: result.error, count: result.count, cap: result.cap },
      { status: result.status }
    );
  }
  return NextResponse.json({ karigar: result.karigar, count: result.count, cap: result.cap });
}
