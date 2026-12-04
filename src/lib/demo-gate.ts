// P10-07 (N8): the demo blast radius.
//
// The demo PIN is on the login card, so it is public knowledge. A single
// `NEXT_PUBLIC_DEMO=1` must therefore never be enough to wipe a database. Every
// destructive demo route goes through this gate, which asks for a second,
// deployment-level flag AND a typed confirmation that must never come from the
// session or the URL.
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import type { ActorSession } from "@/lib/auth";

/** The word a caller has to type. Compared exactly; no trimming, no case folding. */
export const RESET_CONFIRM_WORD = "RESET";
export const RESET_RATE_LIMIT_MAX = 3;
export const RESET_RATE_LIMIT_WINDOW_MS = 60 * 60 * 1000;

export type DemoResetGate = { ok: true; jewellerId: string };

/**
 * One demo reset, or the response that refuses it.
 *
 * Order matters and is deliberate:
 *   1. `NEXT_PUBLIC_DEMO` — a production build must not even reveal the route.
 *   2. the session — before the reset flag, so a stranger cannot probe whether
 *      resets are enabled (the auth matrix pins the 401 for anonymous callers).
 *   3. the role — a karigar never resets a shop.
 *   4. `DEMO_RESET_ENABLED` — the operator-level switch.
 *   5. the typed body confirmation — never a session, header or query value.
 *   6. the per-shop hourly limit.
 */
export async function requireDemoReset(
  req: Request,
  body: unknown,
  actor: ActorSession | null
): Promise<DemoResetGate | NextResponse> {
  void req; // kept in the signature: guards read the request, not the body only.

  if (process.env.NEXT_PUBLIC_DEMO !== "1") {
    return NextResponse.json({ error: "Demo mode disabled" }, { status: 403 });
  }

  if (!actor) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (actor.role !== "jeweller" || !actor.jewellerId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  if (process.env.DEMO_RESET_ENABLED !== "1") {
    return NextResponse.json({ error: "Demo reset disabled" }, { status: 403 });
  }

  const confirm = (body as { confirm?: unknown } | null | undefined)?.confirm;
  if (confirm !== RESET_CONFIRM_WORD) {
    return NextResponse.json({ error: "Type RESET to confirm" }, { status: 400 });
  }

  const limited = await checkResetRateLimit(actor.jewellerId);
  if (!limited.allowed) {
    return NextResponse.json(
      { error: "Too many demo resets. Try again later.", retryAfterSeconds: limited.retryAfterSeconds },
      { status: 429 }
    );
  }

  return { ok: true, jewellerId: actor.jewellerId };
}

/**
 * Three resets per shop per hour. Reuses the LoginAttempt table (the schema is
 * fixed here, so no new table) with a `reset:<jewellerId>` key, which can never
 * collide with the client IPs the login limiter stores.
 */
async function checkResetRateLimit(
  jewellerId: string
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  const bucket = `reset:${jewellerId}`;
  const windowStart = new Date(Date.now() - RESET_RATE_LIMIT_WINDOW_MS);
  const count = await db.loginAttempt.count({
    where: { ip: bucket, createdAt: { gte: windowStart } },
  });

  if (count >= RESET_RATE_LIMIT_MAX) {
    const oldest = await db.loginAttempt.findFirst({
      where: { ip: bucket, createdAt: { gte: windowStart } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    const retryAfterSeconds = oldest
      ? Math.max(
          1,
          Math.ceil((oldest.createdAt.getTime() + RESET_RATE_LIMIT_WINDOW_MS - Date.now()) / 1000)
        )
      : Math.round(RESET_RATE_LIMIT_WINDOW_MS / 1000);
    return { allowed: false, retryAfterSeconds };
  }

  await db.loginAttempt.create({ data: { ip: bucket } });
  return { allowed: true };
}
