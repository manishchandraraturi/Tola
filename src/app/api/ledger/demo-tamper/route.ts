import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { hashChain } from "@/lib/tola";
import { getActor } from "@/lib/auth";
import { requireDemoReset } from "@/lib/demo-gate";

export const dynamic = "force-dynamic";

// DEMO ONLY. Two buttons in the Ledger tab call this:
//  - "tamper": edit an entry's text straight in the database and leave its
//    stored hash alone, so "Verify chain" shows exactly where it broke. P10-07:
//    it only ever touches an entry belonging to the caller's own shop.
//  - "repair": recompute prevHash and hash for every entry in seq order, so the
//    chain links up again. The chain is global and hash-linked, so a repair is
//    global by nature.
export async function POST(req: NextRequest) {
  const body = await req.json().catch(() => ({}));
  const gate = await requireDemoReset(req, body, await getActor(req));
  if (gate instanceof NextResponse) return gate;

  const action = String((body as { action?: unknown }).action ?? "");

  if (action === "tamper") {
    const latest = await db.ledgerEntry.findFirst({
      where: { slip: { jewellerId: gate.jewellerId } },
      orderBy: { seq: "desc" },
    });
    if (!latest) return NextResponse.json({ error: "There are no entries yet." }, { status: 404 });

    await db.ledgerEntry.update({
      where: { id: latest.id },
      data: { text: `${latest.text} (edited in DEMO)` },
    });
    return NextResponse.json({ ok: true });
  }

  if (action === "repair") {
    await db.$transaction(async (tx) => {
      const entries = await tx.ledgerEntry.findMany({ orderBy: { seq: "asc" } });
      let prevHash = "GENESIS";
      for (const e of entries) {
        const hash = hashChain(
          e.seq,
          prevHash,
          e.kind,
          e.actor,
          e.slipId ?? null,
          e.createdAt,
          e.text,
          e.hashVersion ?? 1
        );
        await tx.ledgerEntry.update({ where: { id: e.id }, data: { prevHash, hash } });
        prevHash = hash;
      }
    });
    return NextResponse.json({ ok: true });
  }

  return NextResponse.json({ error: "action must be 'tamper' or 'repair'." }, { status: 400 });
}
