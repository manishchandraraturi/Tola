import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireJeweller } from "@/lib/auth";
import { consumeOtpChallenge } from "@/lib/otp";
import { appendLedger } from "@/lib/tola";

export const dynamic = "force-dynamic";

// P9-03: a refiner's claim only reduces the wastage on a slip once the jeweller
// acknowledges it. The lot is created PENDING by the public refiner link; this
// route is the jeweller's OTP-signed acceptance of that specific lot.
//
// lib/otp.ts keeps its purpose union closed for this task, and the challenge row
// stores the purpose as a plain string, so the new purpose is narrowed once here
// instead of widening the library type.
type OtpPurpose = Parameters<typeof consumeOtpChallenge>[0]["purpose"];
const SCRAP_PURPOSE = "acknowledge-scrap" as OtpPurpose;

const round2 = (n: number) => Math.round(n * 100) / 100;

export async function POST(
  req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  const slip = await db.slip.findUnique({
    where: { id },
    select: {
      id: true,
      number: true,
      jewellerId: true,
      weightGrams: true,
      pieceWeightGrams: true,
      scrapWeightGrams: true,
    },
  });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  // Another shop's scrap is none of this jeweller's business.
  if (slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const body = await req.json().catch(() => ({}));
  const challengeId = String(body?.challengeId ?? "");
  const code = String(body?.code ?? "");
  const lotId = String(body?.lotId ?? "");
  if (!challengeId || !code)
    return NextResponse.json({ error: "OTP required" }, { status: 400 });
  if (!lotId)
    return NextResponse.json(
      { error: "Choose the refiner lot to acknowledge." },
      { status: 400 }
    );

  const lot = await db.scrapLot.findUnique({ where: { id: lotId } });
  if (!lot || lot.slipId !== slip.id)
    return NextResponse.json(
      { error: "That refiner lot is not on this slip." },
      { status: 404 }
    );
  if (lot.status === "ACKNOWLEDGED")
    return NextResponse.json(
      { error: "This refiner lot is already acknowledged." },
      { status: 409 }
    );

  // The accounting check runs before the OTP is consumed: a lot that cannot be
  // acknowledged must not burn a challenge (they are rate-limited to one per
  // ten minutes).
  const acknowledged = await db.scrapLot.aggregate({
    where: { slipId: slip.id, status: "ACKNOWLEDGED" },
    _sum: { recoveredG: true },
  });
  const alreadyRecovered = round2(acknowledged._sum.recoveredG ?? 0);
  const piece = slip.pieceWeightGrams ?? 0;
  const scrap = slip.scrapWeightGrams ?? 0;
  const total = round2(piece + scrap + alreadyRecovered + lot.recoveredG);
  if (total > slip.weightGrams) {
    return NextResponse.json(
      {
        error:
          `Acknowledging ${lot.recoveredG} g would take the slip past the ${slip.weightGrams} g issued ` +
          `(piece ${piece} g + scrap ${scrap} g + acknowledged ${alreadyRecovered} g + this lot ${lot.recoveredG} g).`,
      },
      { status: 400 }
    );
  }

  // OTP before any mutation: the proof is the jeweller's signature on the lot.
  let proof: string;
  try {
    const result = await consumeOtpChallenge({
      challengeId,
      code,
      // P10-04b: the challenge is minted for `jeweller:<id>`, not a bare role.
      actor: actor.actorString,
      purpose: SCRAP_PURPOSE,
      targetId: slip.id,
    });
    if (!result.ok) {
      return NextResponse.json({ error: result.error }, { status: 400 });
    }
    proof = result.proof;
  } catch (err) {
    return NextResponse.json({ error: (err as Error).message }, { status: 400 });
  }

  const now = new Date();
  const updated = await db.scrapLot.update({
    where: { id: lot.id },
    data: { status: "ACKNOWLEDGED", acknowledgedAt: now, acknowledgedProof: proof },
  });

  await appendLedger(
    {
      kind: "SCRAP_ACKNOWLEDGED",
      text: `Acknowledged ${round2(lot.recoveredG)} g recovered by refiner`,
      actor: "jeweller",
      slipId: slip.id,
      proof,
    },
    db
  );

  return NextResponse.json({
    ok: true,
    lot: {
      id: updated.id,
      recoveredG: updated.recoveredG,
      status: updated.status,
      acknowledgedAt: updated.acknowledgedAt,
    },
  });
}
