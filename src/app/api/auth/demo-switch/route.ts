import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { COOKIE_NAME, signSession, verifySession } from "@/lib/auth";
import { checkLoginRateLimit, clientIpFromRequest } from "@/lib/rate-limit";

export const dynamic = "force-dynamic";

const DEMO_RETURN_COOKIE = "tola_demo_return";

function sessionCookieOptions() {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    path: "/",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 7,
  };
}

export async function POST(req: NextRequest) {
  if (process.env.NEXT_PUBLIC_DEMO !== "1") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const ip = clientIpFromRequest(req);
  const limit = await checkLoginRateLimit(ip);
  if (!limit.allowed) {
    return NextResponse.json(
      { error: "Too many requests. Try again later." },
      {
        status: 429,
        headers: limit.retryAfterSeconds
          ? { "Retry-After": String(limit.retryAfterSeconds) }
          : undefined,
      }
    );
  }

  const raw = req.cookies.get(COOKIE_NAME)?.value;
  const payload = raw ? verifySession(raw) : null;
  if (!raw || !payload) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = (await req.json().catch(() => ({}))) as {
    action?: string;
    karigarId?: string;
  };

  if (body.action === "to-karigar") {
    if (payload.role !== "jeweller" || !payload.jewellerId) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const karigarId = typeof body.karigarId === "string" ? body.karigarId : "";
    if (!karigarId) {
      return NextResponse.json({ error: "Select a karigar" }, { status: 400 });
    }

    const link = await db.karigarLink.findFirst({
      where: { jewellerId: payload.jewellerId, karigarId },
      select: { id: true },
    });
    if (!link) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const nextToken = signSession({ role: "karigar", karigarId });
    const res = NextResponse.json({ ok: true, role: "karigar", karigarId });
    res.cookies.set(DEMO_RETURN_COOKIE, raw, {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 60 * 60 * 2,
    });
    res.cookies.set(COOKIE_NAME, nextToken, sessionCookieOptions());
    return res;
  }

  if (body.action === "back") {
    if (payload.role !== "karigar") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }
    const returnRaw = req.cookies.get(DEMO_RETURN_COOKIE)?.value;
    const returnPayload = returnRaw ? verifySession(returnRaw) : null;
    if (!returnRaw || !returnPayload || returnPayload.role !== "jeweller") {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const res = NextResponse.json({ ok: true, role: "jeweller" });
    res.cookies.set(COOKIE_NAME, returnRaw, sessionCookieOptions());
    res.cookies.set(DEMO_RETURN_COOKIE, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      secure: process.env.NODE_ENV === "production",
      maxAge: 0,
    });
    return res;
  }

  return NextResponse.json({ error: "Invalid action" }, { status: 400 });
}
