import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireJeweller } from "@/lib/auth";

export const dynamic = "force-dynamic";

// Save the customer details that travel with the customer status link.
// These are optional: a slip without them still works, it just has no one to
// send the link to.
export async function PATCH(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;

  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  const body = await req.json();

  const slip = await db.slip.findUnique({
    where: { id },
    select: { id: true, jewellerId: true },
  });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  // P9-02: customer details belong to the shop that issued the slip. Another
  // jeweller's session must not be able to rewrite the name on this link.
  if (slip.jewellerId && slip.jewellerId !== actor.jewellerId)
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });

  const customerName = String(body.customerName ?? "").trim().slice(0, 80) || null;
  const customerPhone = String(body.customerPhone ?? "").trim().slice(0, 24) || null;

  const updated = await db.slip.update({
    where: { id },
    data: { customerName, customerPhone },
    select: { id: true, customerName: true, customerPhone: true, publicToken: true },
  });

  return NextResponse.json({ slip: updated });
}
