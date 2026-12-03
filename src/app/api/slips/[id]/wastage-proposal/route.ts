import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import {
  submitWastageProposal,
  respondWastageProposal,
} from "@/lib/tola";
import { consumeOtpChallenge } from "@/lib/otp";

export const dynamic = "force-dynamic";

// Wastage counter-proposal (P4).
//  - propose: the karigar proposes a different wastage % on an ISSUED slip.
//  - accept / decline: the jeweller answers. Accept sets the agreed %.
// While a proposal is PENDING the karigar's confirm/approve taps are blocked.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  const body = await req.json().catch(() => ({ }));

  const action =
    String(body.action ?? "") ||
    (body.accept === true ? "accept" : body.accept === false ? "decline" : "propose");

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
      // P10-04b: minted as `jeweller:<id>` / `karigar:<id>`; a bare role never matches.
      actor: actor.actorString,
      purpose: "approve",
      targetId: id,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    proof = result.proof;
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  if (action === "propose") {
    // Only the karigar on the slip can counter-propose, and only for himself.
    if (actor.role !== "karigar" || !actor.karigarId)
      return NextResponse.json(
        { error: "Only the karigar on this slip can propose a wastage change." },
        { status: 403 }
      );

    const slip = await db.slip.findUnique({
      where: { id },
      select: { karigarId: true },
    });
    if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
    if (slip.karigarId !== actor.karigarId)
      return NextResponse.json(
        { error: "This slip belongs to another karigar." },
        { status: 403 }
      );

    const result = await submitWastageProposal(db, {
      slipId: id,
      karigarId: actor.karigarId,
      pct: Number(body.pct ?? body.wastageProposedPct),
      note: String(body.note ?? ""),
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
    }
    return NextResponse.json({ slip: result.slip });
  }

  if (action === "accept" || action === "decline") {
    // Only the jeweller answers a counter-proposal.
    if (actor.role !== "jeweller")
      return NextResponse.json(
        { error: "Only the jeweller can accept or decline a wastage proposal." },
        { status: 403 }
      );

    // P5-04b: only the shop that issued the slip may answer its proposal.
    const owned = await db.slip.findUnique({
      where: { id },
      select: { jewellerId: true },
    });
    if (!owned) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
    if (owned.jewellerId !== actor.jewellerId)
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });

    const result = await respondWastageProposal(db, {
      slipId: id,
      side: "jeweller",
      accept: action === "accept",
      note: String(body.note ?? ""),
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
    }
    return NextResponse.json({ slip: result.slip });
  }

  return NextResponse.json(
    { error: "action must be 'propose', 'accept' or 'decline'." },
    { status: 400 }
  );
}