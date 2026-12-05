import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { signReceipt, verifyReceipt } from "@/lib/tola";

export const dynamic = "force-dynamic";

// P11-01a: the signed receipt for one slip. It seals the latest ledger entry
// (the chain head) with an HMAC so either side can prove the record they hold
// is the record the server wrote. Access is the same as the statement: the
// owning shop's jeweller, or the karigar the slip was issued to.
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;

  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  const slip = await db.slip.findUnique({
    where: { id },
    select: { id: true, number: true, status: true, jewellerId: true, karigarId: true },
  });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });

  if (actor.role === "jeweller" && slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (actor.role === "karigar" && slip.karigarId !== actor.karigarId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const head = await db.ledgerEntry.findFirst({
    where: { slipId: id },
    orderBy: { seq: "desc" },
    select: { seq: true, hash: true },
  });

  const receipt = {
    slipNumber: slip.number,
    headSeq: head?.seq ?? null,
    headHash: head?.hash ?? "GENESIS",
    issuedAt: new Date().toISOString(),
  };
  const secret = process.env.AUTH_SECRET ?? "tola-dev-secret-change-me";
  const signature = signReceipt(receipt, secret);

  return NextResponse.json(
    {
      slipNumber: slip.number,
      status: slip.status,
      receipt,
      signature,
      verified: verifyReceipt(receipt, signature, secret),
    },
    { headers: { "Cache-Control": "no-store" } }
  );
}
