import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { verifySession, COOKIE_NAME } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  const raw = req.cookies.get(COOKIE_NAME)?.value;
  let actor: {
    role: "jeweller" | "karigar";
    jewellerId?: string;
    karigarId?: string;
    name: string;
  } | null = null;

  if (raw) {
    const payload = verifySession(raw);
    if (payload && payload.role === "jeweller") {
      // P5-04b: the name comes from the jeweller's own row, not a hardcoded
      // string. Old tokens without an id fall back to the first shop.
      const jeweller = payload.jewellerId
        ? await db.jeweller.findUnique({ where: { id: payload.jewellerId } })
        : await db.jeweller.findFirst({ orderBy: { name: "asc" } });
      if (jeweller) {
        actor = { role: "jeweller", jewellerId: jeweller.id, name: jeweller.name };
      }
    } else if (payload && payload.role === "karigar" && payload.karigarId) {
      const k = await db.karigar.findUnique({ where: { id: payload.karigarId } });
      if (k) {
        actor = { role: "karigar", karigarId: k.id, name: k.name };
      }
    }
  }

  // P1-05: the roster is a demo affordance only (pick a name on the login
  // screen). In a real deployment it would hand every karigar's name to an
  // anonymous caller, so outside demo mode the list is empty.
  const karigars =
    process.env.NEXT_PUBLIC_DEMO === "1"
      ? await db.karigar.findMany({
          select: { id: true, name: true, speciality: true, city: true },
          orderBy: { name: "asc" },
        })
      : [];

  const returnRaw =
    process.env.NEXT_PUBLIC_DEMO === "1"
      ? req.cookies.get("tola_demo_return")?.value
      : undefined;
  const returnPayload = returnRaw ? verifySession(returnRaw) : null;
  const demoReturn = Boolean(returnPayload && returnPayload.role === "jeweller");

  return NextResponse.json({ actor, karigars, demoReturn });
}