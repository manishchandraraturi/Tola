import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { appendLedger } from "@/lib/tola";

export const dynamic = "force-dynamic";

/** P9-03: one claim from a refiner link cannot be more than this share of the
 *  gold issued on the slip. A 25 g slip therefore allows at most 1.25 g. */
export const MAX_LOT_SHARE = 0.05;
/** P9-03: the same grams, on the same slip, twice inside this window is a
 *  double-tap (or a replayed form), not a second lot. */
export const DUPLICATE_WINDOW_MS = 60_000;

const round2 = (n: number) => Math.round(n * 100) / 100;

function bad(message: string, status = 400) {
  return NextResponse.json(
    { error: message },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

// Public endpoint used by the refiner link. A valid refiner token is the only
// authorisation; it can only add a scrap recovery to that one slip. The token
// is separate from the customer's publicToken, so the status link cannot be
// replayed here to log scrap.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => null);
  const token = typeof body?.token === "string" ? body.token : "";
  const recoveredG = Number(body?.recoveredG);

  if (!token || token.length > 128) return bad("This refiner link is not available.", 404);
  if (!Number.isFinite(recoveredG) || recoveredG <= 0 || recoveredG > 1000) {
    return bad("Enter the recovered gold in grams (more than 0).");
  }

  const slip = await db.slip.findUnique({
    where: { refinerToken: token },
    select: {
      id: true,
      number: true,
      weightGrams: true,
      pieceWeightGrams: true,
      scrapWeightGrams: true,
      publicTokenRevokedAt: true,
    },
  });
  if (!slip || slip.publicTokenRevokedAt) {
    return bad("This refiner link is not available.", 404);
  }

  const grams = round2(recoveredG);

  // P9-03: a single lot is capped at 5% of the gold issued.
  const maxLotGrams = slip.weightGrams * MAX_LOT_SHARE;
  if (grams > maxLotGrams) {
    return bad(
      `A single refiner lot cannot exceed ${round2(maxLotGrams)} g (5% of the ${slip.weightGrams} g issued).`
    );
  }

  // P9-03: the same claim twice in a minute is a double submission.
  const duplicate = await db.scrapLot.findFirst({
    where: {
      slipId: slip.id,
      recoveredG: grams,
      refinedAt: { gte: new Date(Date.now() - DUPLICATE_WINDOW_MS) },
    },
    select: { id: true },
  });
  if (duplicate) {
    return bad("This lot was just submitted. Wait a minute before sending it again.");
  }

  // P9-03: piece + scrap + acknowledged recovery + this lot can never exceed
  // what was issued. Only acknowledged lots count here, because a pending lot
  // has not been accepted by the jeweller yet.
  const acknowledged = await db.scrapLot.aggregate({
    where: { slipId: slip.id, status: "ACKNOWLEDGED" },
    _sum: { recoveredG: true },
  });
  const alreadyRecovered = round2(acknowledged._sum.recoveredG ?? 0);
  const piece = slip.pieceWeightGrams ?? 0;
  const scrap = slip.scrapWeightGrams ?? 0;
  const total = round2(piece + scrap + alreadyRecovered + grams);
  if (total > slip.weightGrams) {
    return bad(
      `This lot would take the slip past the ${slip.weightGrams} g issued ` +
        `(piece ${piece} g + scrap ${scrap} g + acknowledged ${alreadyRecovered} g + this lot ${grams} g).`
    );
  }

  const lot = await db.scrapLot.create({
    data: {
      slipId: slip.id,
      recoveredG: grams,
      refinerProof: "refiner-link",
      status: "PENDING",
    },
  });

  await appendLedger({
    kind: "REFINER_RECOVERY",
    text: `Recovered ${grams} grams from scrap`,
    slipId: slip.id,
    actor: "refiner",
  });

  return NextResponse.json(
    {
      ok: true,
      lot: { id: lot.id, recoveredG: lot.recoveredG, status: lot.status },
      note: "Waiting for the jeweller to acknowledge this lot before it reduces wastage.",
    },
    { headers: { "Cache-Control": "private, no-store" } }
  );
}
