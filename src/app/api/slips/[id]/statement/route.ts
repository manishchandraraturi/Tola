import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession, requireOwningKarigar } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  if (actor.role === "karigar") {
    const guard = await requireOwningKarigar(req, id);
    if (guard instanceof NextResponse) return guard;
  }

  // Ownership for a karigar was enforced above; a jeweller sees every slip.
  const slip = await db.slip.findUnique({ where: { id }, include: { karigar: true, payment: true } });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });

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
      entries,
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
