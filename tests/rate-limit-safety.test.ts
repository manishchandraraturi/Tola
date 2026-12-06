// P12-01: DEMO_RATE_LIMIT_BYPASS must never skip the per-IP login rate limit in
// production. It is only an escape hatch when NEXT_PUBLIC_DEMO=1 AND NODE_ENV is
// not "production". These tests drive checkLoginRateLimit directly against a fake
// loginAttempt table so the 10/11-attempt boundary is deterministic.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => ({
  store: [] as Array<{ ip: string; createdAt: Date }>,
}));

vi.mock("@/lib/db", () => ({
  db: {
    loginAttempt: {
      count: async ({ where }: { where: { ip: string; createdAt: { gte: Date } } }) =>
        hoisted.store.filter((r) => r.ip === where.ip && r.createdAt >= where.createdAt.gte).length,
      findFirst: async ({ where }: { where: { ip: string; createdAt: { gte: Date } } }) => {
        const matches = hoisted.store
          .filter((r) => r.ip === where.ip && r.createdAt >= where.createdAt.gte)
          .sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
        return matches[0] ?? null;
      },
      create: async ({ data }: { data: { ip: string } }) => {
        hoisted.store.push({ ip: data.ip, createdAt: new Date() });
        return {};
      },
    },
  },
}));

import { checkLoginRateLimit, LOGIN_RATE_LIMIT_MAX_ATTEMPTS } from "@/lib/rate-limit";

beforeEach(() => {
  hoisted.store.length = 0;
  vi.unstubAllEnvs();
});

afterEach(() => {
  vi.unstubAllEnvs();
});

describe("P12-01 DEMO_RATE_LIMIT_BYPASS safety", () => {
  it("still enforces the per-IP limit when bypass is set in production", async () => {
    vi.stubEnv("DEMO_RATE_LIMIT_BYPASS", "1");
    vi.stubEnv("NEXT_PUBLIC_DEMO", "");
    vi.stubEnv("NODE_ENV", "production");

    const ip = "203.0.113.77";
    for (let i = 1; i <= LOGIN_RATE_LIMIT_MAX_ATTEMPTS; i++) {
      const res = await checkLoginRateLimit(ip);
      expect(res.allowed).toBe(true);
    }

    const eleventh = await checkLoginRateLimit(ip);
    expect(eleventh.allowed).toBe(false);
    expect(eleventh.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("skips the per-IP limit only when demo mode is on outside production", async () => {
    vi.stubEnv("DEMO_RATE_LIMIT_BYPASS", "1");
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    vi.stubEnv("NODE_ENV", "test");

    const ip = "203.0.113.78";
    for (let i = 1; i <= LOGIN_RATE_LIMIT_MAX_ATTEMPTS + 1; i++) {
      const res = await checkLoginRateLimit(ip);
      expect(res.allowed).toBe(true);
    }
  });
});
