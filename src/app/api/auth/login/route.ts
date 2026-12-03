import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { signSession, verifyPin } from "@/lib/auth";
import { checkLoginRateLimit, clientIpFromRequest } from "@/lib/rate-limit";
import { seedIfEmpty } from "@/lib/tola";

export const dynamic = "force-dynamic";

// P5-04a: the login screen needs the list of shops to pick from. Names and ids
// only — PIN hashes, salts and lockout state never leave the server.
export async function GET() {
  // A brand-new database has no shop to log in as, so the demo seed has to run
  // before the login screen asks for the list. seedIfEmpty() is a no-op once a
  // karigar exists, so this never touches a workshop that is already in use.
  await seedIfEmpty();
  const jewellers = await db.jeweller.findMany({
    orderBy: { name: "asc" },
    select: { id: true, name: true, city: true },
  });
  return NextResponse.json({ jewellers }, { headers: { "Cache-Control": "no-store" } });
}

export async function POST(req: Request) {
  const body = await req.json();
  const { role, karigarId, jewellerId, pin } = body;

  // Validate role
  if (role !== "jeweller" && role !== "karigar") {
    return NextResponse.json({ error: "Role must be 'jeweller' or 'karigar'." }, { status: 400 });
  }

  // Validate PIN is exactly 4 digits
  const pinStr = pin ?? "";
  if (!/^\d{4}$/.test(pinStr)) {
    return NextResponse.json({ error: "PIN must be exactly 4 digits." }, { status: 400 });
  }

  // Per-IP rate limit, checked before the PIN is verified.
  const ip = clientIpFromRequest(req);
  const limit = await checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many login attempts. Try again in 5 minutes." },
      {
        status: 429,
        headers: limit.retryAfterSeconds ? { "Retry-After": String(limit.retryAfterSeconds) } : undefined,
      }
    );
  }

  if (role === "jeweller") {
    // P5-04a: a jeweller logs in as one specific shop, so the PIN is checked
    // against that row (and its own lockout), not a shared singleton.
    if (!jewellerId || typeof jewellerId !== "string") {
      return NextResponse.json({ error: "Select a jeweller" }, { status: 400 });
    }

    const account = await db.jeweller.findUnique({ where: { id: jewellerId } });
    if (!account) return NextResponse.json({ error: "Jeweller not found." }, { status: 404 });

    if (account.lockedUntil && account.lockedUntil.getTime() > Date.now()) {
      return NextResponse.json(
        { error: "Too many wrong PIN attempts. Try again later." },
        { status: 429 }
      );
    }

    const valid = verifyPin(pin, account.pinHash, account.pinSalt);
    if (!valid) {
      // Count the miss; five misses lock the account for five minutes.
      const updated = await db.jeweller.update({
        where: { id: account.id },
        data: { failedAttempts: { increment: 1 } },
      });
      if (updated.failedAttempts >= 5) {
        await db.jeweller.update({
          where: { id: account.id },
          data: { lockedUntil: new Date(Date.now() + 5 * 60 * 1000) },
        });
      }
      return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });
    }

    // Success: reset lockout and failed attempts
    await db.jeweller.update({
      where: { id: account.id },
      data: { failedAttempts: 0, lockedUntil: null },
    });

    const token = signSession({ role: "jeweller", jewellerId: account.id });
    const res = NextResponse.json({
      ok: true,
      jewellerId: account.id,
      actor: {
        role: "jeweller",
        jewellerId: account.id,
        // P10-03: the shop id belongs in the actor string, matching getActor().
        actorString: `jeweller:${account.id}`,
        name: account.name,
      },
    });
    res.cookies.set("tola_session", token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 7 });
    return res;
  } else {
    // role === "karigar"
    if (!karigarId || typeof karigarId !== "string") {
      return NextResponse.json({ error: "Select a karigar" }, { status: 400 });
    }

    const karigar = await db.karigar.findUnique({ where: { id: karigarId } });
    if (!karigar) return NextResponse.json({ error: "Karigar not found." }, { status: 404 });

    if (!karigar.pinHash || !karigar.pinSalt) {
      return NextResponse.json({ error: "PIN not set for this karigar." }, { status: 401 });
    }

    if (karigar.lockedUntil && karigar.lockedUntil.getTime() > Date.now()) {
      return NextResponse.json(
        { error: "Too many wrong PIN attempts. Try again later." },
        { status: 429 }
      );
    }

    const valid = verifyPin(pinStr, karigar.pinHash, karigar.pinSalt);
    if (!valid) {
      // Count the miss; five misses lock the account for five minutes.
      const updated = await db.karigar.update({
        where: { id: karigarId },
        data: { failedAttempts: { increment: 1 } },
      });
      if (updated.failedAttempts >= 5) {
        await db.karigar.update({
          where: { id: karigarId },
          data: { lockedUntil: new Date(Date.now() + 5 * 60 * 1000) },
        });
      }
      return NextResponse.json({ error: "Wrong PIN" }, { status: 401 });
    }

    // Success: reset lockout and failed attempts
    await db.karigar.update({
      where: { id: karigarId },
      data: { failedAttempts: 0, lockedUntil: null },
    });

    const token = signSession({ role: "karigar", karigarId: karigar.id });
    const res = NextResponse.json({ ok: true, actor: { role: "karigar", karigarId: karigar.id, actorString: `karigar:${karigar.id}`, name: karigar.name } });
    res.cookies.set("tola_session", token, { httpOnly: true, sameSite: "lax", path: "/", secure: process.env.NODE_ENV === "production", maxAge: 60 * 60 * 24 * 7 });
    return res;
  }
}