import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

// P1-05: the karigar's own consent switch for the public passport. The karigar
// is taken from the session, never from the request body, so one karigar can
// never flip another's consent. A token is minted on first enable and then
// reused, so turning the passport off and on again keeps the same link.
export async function POST(req: Request) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  if (actor.role !== "karigar" || !actor.karigarId) {
    return NextResponse.json(
      { error: "Only a karigar can change their Passport." },
      { status: 403 }
    );
  }

  const karigar = await db.karigar.findUnique({ where: { id: actor.karigarId } });
  if (!karigar) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const updated = await db.karigar.update({
    where: { id: karigar.id },
    data: {
      passportEnabled: !karigar.passportEnabled,
      passportToken: karigar.passportToken ?? randomUUID(),
    },
    select: { passportEnabled: true, passportToken: true },
  });

  return NextResponse.json(updated);
}
