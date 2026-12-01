import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireJeweller } from "@/lib/auth";
import { recordUpiPayment } from "@/lib/tola";
import { PayPaymentSchema } from "@/lib/validators";

export const dynamic = "force-dynamic";

// The jeweller has paid in their own UPI app and records the 12-digit reference.
// This does not move money — it records what the app did and moves the payment
// to PENDING_CONFIRMATION until the karigar confirms receipt.
export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  // Only the jeweller sends money out, so only the jeweller may record it.
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  // Validate before recording anything. Body shape is not tenant data, so this
  // stays ahead of the ownership lookup and keeps the 400 contract.
  const parsed = PayPaymentSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid input", details: parsed.error.format() },
      { status: 400 }
    );
  }

  // P9-02: only the shop that owes this payment may record its UPI reference.
  const payment = await db.payment.findUnique({
    where: { id },
    select: { id: true, slip: { select: { jewellerId: true } } },
  });
  if (!payment) return NextResponse.json({ error: "Payment not found." }, { status: 404 });
  if (payment.slip.jewellerId && payment.slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const result = await recordUpiPayment(db, {
    paymentId: id,
    upiRef: parsed.data.upiRef,
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status ?? 400 });
  }
  return NextResponse.json({ payment: result.payment });
}
