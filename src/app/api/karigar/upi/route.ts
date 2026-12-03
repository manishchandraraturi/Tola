import { NextResponse } from "next/server";
import { requireSession } from "@/lib/auth";
import { db } from "@/lib/db";

export const dynamic = "force-dynamic";

/** A UPI id looks like name@bank: word characters, dots and dashes, one @. */
const UPI_ID = /^[\w.\-]+@[\w]+$/;

// P10-04 (N5b): the karigar owns their payout address. Only they can set it, and
// nothing else in the app ever guesses one from a phone number.
export async function POST(req: Request) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  if (actor.role !== "karigar") {
    return NextResponse.json(
      { error: "Only a karigar can set their own UPI id." },
      { status: 403 }
    );
  }

  const body = await req.json().catch(() => ({}));
  const upiId = String((body as { upiId?: unknown }).upiId ?? "").trim();

  if (!UPI_ID.test(upiId)) {
    return NextResponse.json(
      { error: "That does not look like a UPI id. Use the form name@bank." },
      { status: 400 }
    );
  }

  const karigar = await db.karigar.update({
    where: { id: actor.karigarId },
    data: { upiId },
  });

  return NextResponse.json({ ok: true, upiId: karigar.upiId });
}
