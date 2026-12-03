import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { appendLedger } from "@/lib/tola";
import { consumeOtpChallenge } from "@/lib/otp";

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
  // P5-04b: another shop's dispute is none of this jeweller's business.
  if (actor.role === "jeweller" && slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (slip.status !== "RETURNED")
    return NextResponse.json(
      { error: `Disputes are flagged on RETURNED slips; this one is ${slip.status}.` },
      { status: 400 }
    );

  // Read OTP challenge request body
  const { challengeId, code } = body;
  if (!challengeId || !code) {
    return NextResponse.json({ error: "OTP required" }, { status: 400 });
  }

  // Verify OTP before any DB mutation
  let proof: string;
  try {
    const result = await consumeOtpChallenge({
      challengeId,
      code,
      // P10-04b: challenges are minted with the session's actor string
      // (`jeweller:<id>` / `karigar:<id>`), so they must be consumed with it.
      actor: actor.actorString,
      purpose: "resolve-dispute",
      targetId: id,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    proof = result.proof;
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const who = side === "jeweller" ? "Jeweller" : slip.karigar.name;

  // ---- resolve an open dispute ----
  if (resolve) {
    if (!slip.disputed)
      return NextResponse.json({ error: "There is no open dispute on this slit." }, { status: 400 });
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