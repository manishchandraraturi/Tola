import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireOwningKarigar } from "@/lib/auth";
import { consumeOtpChallenge } from "@/lib/otp";
import { appendLedger } from "@/lib/tola";

export const dynamic = "force-dynamic";

// The karigar confirms the slip on his phone. Nothing changes without both taps.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const actor = await requireOwningKarigar(req, id);
  if (actor instanceof NextResponse) return actor;

  const slip = await db.slip.findUnique({ where: { id }, include: { karigar: true } });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  if (slip.status !== "ISSUED")
    return NextResponse.json({ error: `Slip is already ${slip.status}.` }, { status: 400 });

  // Read OTP challenge request body
  const body = await req.json();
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
      actor: `karigar:${actor.karigarId}`,
      purpose: "confirm",
      targetId: id,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    proof = result.proof;
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  // Update slip status only after successful OTP verification
  const updated = await db.slip.update({
    where: { id },
    data: { status: "WORKING" },
  });

  // Append ledger with OTP proof
  await appendLedger({
    kind: "TAP",
    text: `Both taps done: ${slip.karigar.name} confirmed slip #${slip.number} on his phone. Gold ${slip.weightGrams.toFixed(2)} g now shows in his account.`,
    proof,
    slipId: slip.id,
  }, db);

  return NextResponse.json({ slip: updated });
}