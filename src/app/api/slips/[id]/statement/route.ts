import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireOwningKarigar } from "@/lib/auth";
import { signReceipt, verifyReceipt } from "@/lib/tola";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  if (actor.role === "karigar") {
    const guard = await requireOwningKarigar(req, id);
    if (guard instanceof NextResponse) return guard;
  }

  // Ownership for a karigar was enforced above.
  const slip = await db.slip.findUnique({
    where: { id },
    include: { karigar: true, payment: true, scrapLots: { orderBy: { refinedAt: "asc" } } },
  });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  // P9-01: a jeweller reads their own shop's statements, never another shop's.
  if (actor.role === "jeweller" && slip.jewellerId && slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const entries = await db.ledgerEntry.findMany({
    where: { slipId: id },
    orderBy: { seq: "asc" },
    select: {
      seq: true,
      kind: true,
      text: true,
      actor: true,
      proof: true,
      hash: true,
      prevHash: true,
      createdAt: true,
    },
  });

  // Build the signed receipt: seal the final ledger head.
  const head = entries.length ? entries[entries.length - 1] : null;
  const receipt = {
    slipNumber: slip.number,
    headSeq: head?.seq,
    headHash: head?.hash,
    issuedAt: new Date().toISOString(),
  };
  const secret = process.env.AUTH_SECRET ?? "tola-dev-secret-change-me";
  const signature = signReceipt(receipt, secret);

  return NextResponse.json(
    {
      slip: {
        number: slip.number,
        job: slip.job,
        weightGrams: slip.weightGrams,
        purity: slip.purity,
        isWedding: slip.isWedding,
        dueDate: slip.dueDate,
        wastageAgreedPct: slip.wastageAgreedPct,
        status: slip.status,
        pieceWeightGrams: slip.pieceWeightGrams,
        scrapWeightGrams: slip.scrapWeightGrams,
        wastageActualPct: slip.wastageActualPct,
        // P5-03: refiner recoveries, so the statement can show the reconciliation.
        scrapLots: slip.scrapLots.map((lot) => ({
          id: lot.id,
          recoveredG: lot.recoveredG,
          refinedAt: lot.refinedAt,
          refinerProof: lot.refinerProof,
        })),
        makingCharges: slip.makingCharges,
        karigar: { name: slip.karigar.name, phone: slip.karigar.phone },
        createdAt: slip.createdAt,
        returnedAt: slip.returnedAt,
        jewellerApproved: slip.jewellerApproved,
        jewellerApprovedAt: slip.jewellerApprovedAt,
        karigarApproved: slip.karigarApproved,
        karigarApprovedAt: slip.karigarApprovedAt,
        paidAt: slip.paidAt,
        payDueAt: slip.payDueAt,
        settledAt: slip.settledAt,
        payment: slip.payment
          ? {
              amount: slip.payment.amount,
              method: slip.payment.method,
              status: slip.payment.status,
              upiRef: slip.payment.upiRef,
              paidConfirmedAt: slip.payment.paidConfirmedAt,
              createdAt: slip.payment.createdAt,
            }
          : null,
      },
      generatedAt: new Date().toISOString(),
      finalHash: entries.length ? entries[entries.length - 1].hash : "GENESIS",
      receipt,
      signature,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
