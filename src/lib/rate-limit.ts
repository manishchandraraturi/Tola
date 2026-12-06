import { db } from "@/lib/db";

export const LOGIN_RATE_LIMIT_WINDOW_MS = 5 * 60 * 1000;
export const LOGIN_RATE_LIMIT_MAX_ATTEMPTS = 10;

/**
 * DB-backed login rate limiter: at most 10 attempts per IP in a rolling
 * 5-minute window. Each allowed attempt is recorded, so the counter advances
 * even when the PIN is wrong.
 */
export async function checkLoginRateLimit(
  ip: string
): Promise<{ allowed: boolean; retryAfterSeconds?: number }> {
  // Demo-only escape hatch: skips the per-IP counter so repeated smoke runs and
  // live demos cannot lock themselves out. The per-account lockout in auth.ts
  // still applies, so a real brute-force attempt is still blocked.
  // P12-01: strictly gated — it only applies with demo mode explicitly on AND
  // outside production, so a stray DEMO_RATE_LIMIT_BYPASS=1 on Vercel cannot
  // disable IP rate limiting.
  if (
    process.env.DEMO_RATE_LIMIT_BYPASS === "1" &&
    process.env.NEXT_PUBLIC_DEMO === "1" &&
    process.env.NODE_ENV !== "production"
  )
    return { allowed: true };
  const fiveMinutesAgo = new Date(Date.now() - LOGIN_RATE_LIMIT_WINDOW_MS);
  const count = await db.loginAttempt.count({
    where: { ip, createdAt: { gte: fiveMinutesAgo } },
  });
  if (count >= LOGIN_RATE_LIMIT_MAX_ATTEMPTS) {
    const oldest = await db.loginAttempt.findFirst({
      where: { ip, createdAt: { gte: fiveMinutesAgo } },
      orderBy: { createdAt: "asc" },
      select: { createdAt: true },
    });
    const retryAfterSeconds = oldest
      ? Math.max(1, Math.ceil((oldest.createdAt.getTime() + LOGIN_RATE_LIMIT_WINDOW_MS - Date.now()) / 1000))
      : Math.round(LOGIN_RATE_LIMIT_WINDOW_MS / 1000);
    return { allowed: false, retryAfterSeconds };
  }
  await db.loginAttempt.create({ data: { ip } });
  return { allowed: true };
}

/** First hop of x-forwarded-for, falling back to "unknown" when absent. */
export function clientIpFromRequest(req: Request): string {
  const forwarded = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || "unknown";
}
