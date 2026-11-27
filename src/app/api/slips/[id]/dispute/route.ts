import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { appendLedger } from "@/lib/tola";

export const dynamic = "force-dynamic";

// Disputes: either side can flag a RETURNED slip. An open dispute blocks
// settlement — approvals and the Settler refuse to run — until either side
// marks it resolved. Every step writes a DISPUTE / RESOLVE ledger entry.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // The flagging side is taken from the signed session, never from the body.
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  const side = actor.role;

  const body = await req.json().catch(() => ({}));
  const note = String(body.note ?? "").trim().slice(0, 300);
  const resolve = Boolean(body.resolve);

  const slip = await db.slip.findUnique({ where: { id }, include: { karigar: true } });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  if (actor.role === "karigar" && slip.karigarId !== actor.karigarId)
    return NextResponse.json(
      { error: "This slip belongs to another karigar." },
      { status: 403 }
    );
  if (slip.status !== "RETURNED")
    return NextResponse.json(
      { error: `Disputes are flagged on RETURNED slips; this one is ${slip.status}.` },
      { status: 400 }
    );

  const who = side === "jeweller" ? "Jeweller" : slip.karigar.name;

  // ---- resolve an open dispute ----
  if (resolve) {
    if (!slip.disputed)
      return NextResponse.json({ error: "There is no open dispute on this slip." }, { status: 400 });
    const updated = await db.slip.update({
      where: { id },
      data: { disputed: false },
    });
    await appendLedger(
      "RESOLVE",
      `${who} marked the dispute on slip #${slip.number} as resolved${note ? ` — ${note}` : ""}. Settlement can go ahead.`,
      slip.id
    );
    return NextResponse.json({ slip: updated });
  }

  // ---- open a dispute ----
  if (!slip.disputed) {
    const updated = await db.slip.update({
      where: { id },
      data: {
        disputed: true,
        disputeNote: `${who}: ${note || "no note given"}`,
      },
    });
    await appendLedger(
      "DISPUTE",
      `${who} flagged a dispute on slip #${slip.number}${note ? ` — ${note}` : ""}. Settlement is blocked until it is resolved.`,
      slip.id
    );
    return NextResponse.json({ slip: updated });
  }

  // ---- dispute already open: this side adds their say ----
  const updated = await db.slip.update({
    where: { id },
    data: {
      disputeNote: `${slip.disputeNote ? `${slip.disputeNote}\n` : ""}${who}: ${note || "no note given"}`,
    },
  });
  await appendLedger(
    "DISPUTE",
    `${who} added his side to the dispute on slip #${slip.number}${note ? ` — ${note}` : ""}. Still blocked until resolved.`,
    slip.id
  );
  return NextResponse.json({ slip: updated });
}
