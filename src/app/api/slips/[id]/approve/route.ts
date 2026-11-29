import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import {
  appendLedger,
  paymentDueAt,
  makingCharges,
  buildUpiLink,
} from "@/lib/tola";
import { consumeOtpChallenge } from "@/lib/otp";

export const dynamic = "force-dynamic";

// Approvals: both must tap. When both have tapped, the slip settles and the
// UPI payout goes out on the clock.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // The tapping side is taken from the signed session, never from the body: a
  // caller cannot approve on the other party's behalf.
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  const side = actor.role;

  const slip = await db.slip.findUnique({ where: { id }, include: { karigar: true } });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  if (actor.role === "karigar" && slip.karigarId !== actor.karigarId)
    return NextResponse.json(
      { error: "This slip belongs to another karigar." },
      { status: 403 }
    );
  // P5-04b: a jeweller may only touch slips their own shop issued.
  if (actor.role === "jeweller" && slip.jewellerId && slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (slip.status !== "RETURNED")
    return NextResponse.json({ error: `Slip is ${slip.status}; approvals happen after return.` }, { status: 400 });
  if (slip.disputed)
    return NextResponse.json(
      { error: "This slip has an open dispute — approvals stay blocked until both sides resolve it." },
      { status: 409 }
    );
  if (side === "karigar" && slip.wastageProposalStatus === "PENDING")
    return NextResponse.json(
      {
        error:
          "A wastage counter-proposal is waiting for the jeweller. Approval is blocked until it is accepted or declined.",
      },
      { status: 409 }
    );

  // Read OTP challenge request body
  const body = await req.json().catch(() => ({}));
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
      actor: side === "jeweller" ? "jeweller" : `karigar:${actor.karigarId}`,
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

  const now = new Date();
  const data =
    side === "jeweller"
      ? { jewellerApproved: true, jewellerApprovedAt: now }
      : { karigarApproved: true, karigarApprovedAt: now };
  const bothNow =
    (side === "jeweller" ? true : slip.jewellerApproved) &&
    (side === "karigar" ? true : slip.karigarApproved);
  const dueAt = bothNow ? paymentDueAt(now) : null;

  const updated = await db.slip.update({
    where: { id },
    data: bothNow
      ? { ...data, status: "SETTLED", settledAt: now, payDueAt: dueAt }
      : data,
  });

  await appendLedger(
    {
      kind: "APPROVE",
      text: `${side === "jeweller" ? "Jeweller" : slip.karigar.name} approved slip #${slip.number}.`,
      actor: side === "jeweller" ? "jeweller" : `karigar:${slip.karigarId}`,
      proof,
    },
    db
  );

  let upiLink: string | null = null;
  if (bothNow) {
    const amount = updated.makingCharges ?? makingCharges(updated.weightGrams, updated.labourRatePerGram);
    const payeeVpa = slip.karigar.upiId ?? `${slip.karigar.phone.replace(/\D/g, "")}@upi`;
    upiLink = buildUpiLink({
      payeeVpa,
      payeeName: slip.karigar.name,
      amount,
      note: `Tola Slip ${slip.number}`,
    });
    // Payment starts PENDING with a 24h clock; it is only PAID after the
    // karigar confirms receipt with an OTP.
    await db.payment.upsert({
      where: { slipId: slip.id },
      update: { amount, method: "UPI", status: "PENDING", upiRef: null, paidConfirmedAt: null },
      create: { slipId: slip.id, amount, method: "UPI", status: "PENDING" },
    });
    await appendLedger(
      {
        kind: "SETTLE",
        text: `Slip #${slip.number} settled — both approved. Payment clock started: Rs ${amount.toLocaleString("en-IN")} due by ${dueAt!.toLocaleString("en-IN")}. UPI link is ready for ${slip.karigar.name}.`,
        actor: "jeweller",
        slipId: slip.id,
      },
      db
    );
  }

  return NextResponse.json({ slip: updated, settled: bothNow, payDueAt: dueAt, upiLink });
}