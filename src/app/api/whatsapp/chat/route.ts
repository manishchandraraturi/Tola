import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireSession } from "@/lib/auth";
import { handleWhatsappChat } from "@/lib/whatsapp";

export const dynamic = "force-dynamic";

// P2-04: a one-time code belongs on the karigar's own phone. The DEMO panel may
// echo it back so a judge can walk the whole flow on one screen; every other
// build returns the same reply with the code stripped out, so this route can
// never be used as an OTP oracle by whoever holds the session.
function isDemo() {
  return process.env.NEXT_PUBLIC_DEMO === "1";
}

/** Removes the code (and the demo-only aside) from a demo-panel chat reply. */
function withoutCode<T extends { reply?: string; demoCode?: string }>(payload: T) {
  const { demoCode, ...rest } = payload ?? ({} as T);
  const reply = String(payload?.reply ?? "")
    // The code is harmless here on its own, but the reply is rebuilt from the
    // text so any 6-digit run — however it got in — loses its value.
    .replace(/\b\d{6}\b/g, "***")
    // The demo aside would otherwise advertise that a code was withheld.
    .replace(/\s*\(demo code:[^)]*\)/gi, "")
    .replace(/\s*\(demo code:.*$/gi, "");
  return { ...rest, reply: reply.trim() };
}

// DEMO WhatsApp inbox. A signed-in karigar can only ever act as themselves;
// the jeweller's demo panel names the karigar it is viewing.
export async function POST(req: Request) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;

  const body = await req.json().catch(() => ({}));
  const karigarId =
    actor.role === "karigar" ? actor.karigarId : (body.karigarId as string | undefined);

  if (!karigarId) {
    return NextResponse.json(
      { ok: false, error: "Pick a karigar first.", command: "help", reply: "Pick a karigar first." },
      { status: 400 }
    );
  }

  const karigar = await db.karigar.findUnique({ where: { id: karigarId }, select: { id: true } });
  if (!karigar) {
    return NextResponse.json(
      { ok: false, error: "Unknown karigar.", command: "help", reply: "Unknown karigar." },
      { status: 404 }
    );
  }

  const reply = await handleWhatsappChat(db, {
    karigarId,
    text: typeof body.text === "string" ? body.text : "",
  });

  if (isDemo()) {
    return NextResponse.json(reply, { status: reply.ok ? 200 : 400 });
  }

  // Non-demo: the karigar reads the code off their own handset. Keep the
  // challenge id (it is useless without the code) but drop demoCode and blank
  // the digits, so the reply still says a code was sent.
  return NextResponse.json(withoutCode(reply), { status: reply.ok ? 200 : 400 });
}
