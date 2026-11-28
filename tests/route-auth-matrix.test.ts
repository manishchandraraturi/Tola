// P1-07: authorisation matrix. These run the real route handlers against a
// throwaway SQLite database, so the guards themselves are under test — not a
// mock of them. Two questions, answered for every sensitive route:
//   1. does an anonymous caller get 401?
//   2. does the wrong role get 403?
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMP ?? "/tmp";
  const file = `${tmp}/tola-auth-matrix-${process.pid}-${Date.now()}.db`.replace(/\\/g, "/");
  return { url: `file:${file}` };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db };
});

import { db } from "@/lib/db";
import { reseed } from "@/lib/tola";
import { signSession } from "@/lib/auth";
import { POST as createSlip } from "@/app/api/slips/route";
import { POST as confirmSlip } from "@/app/api/slips/[id]/confirm/route";
import { POST as approveSlip } from "@/app/api/slips/[id]/approve/route";
import { POST as recordPayment } from "@/app/api/payments/[id]/pay/route";
import { GET as exportAudit } from "@/app/api/audit/export/route";
import { POST as runSeed } from "@/app/api/seed/route";
import { GET as listKarigars, POST as addKarigarRoute } from "@/app/api/karigars/route";
import { GET as readState } from "@/app/api/state/route";

const dbFile = hoisted.url.replace(/^file:/, "");
let raviId = "";

function request(method: "GET" | "POST", path: string, cookie?: string) {
  const headers: Record<string, string> = {};
  if (method === "POST") headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers,
    ...(method === "POST" ? { body: "{}" } : {}),
  });
}

/** Dynamic route handlers await `params` before their guard runs. */
const routeParams = (id: string) => ({ params: Promise.resolve({ id }) });

const jewellerCookie = () => `tola_session=${signSession({ role: "jeweller" })}`;
const karigarCookie = (karigarId: string) => `tola_session=${signSession({ role: "karigar", karigarId })}`;

/**
 * Every sensitive endpoint, called exactly as an anonymous browser would call
 * it: no cookie, so the guard must return before any database read.
 */
const anonymousProbes: Array<{ route: string; call: () => Promise<Response> }> = [
  { route: "POST /api/slips", call: () => createSlip(request("POST", "/api/slips")) },
  {
    route: "POST /api/slips/:id/confirm",
    call: () => confirmSlip(request("POST", "/api/slips/unknown/confirm"), routeParams("unknown")),
  },
  {
    route: "POST /api/slips/:id/approve",
    call: () => approveSlip(request("POST", "/api/slips/unknown/approve"), routeParams("unknown")),
  },
  {
    route: "POST /api/payments/:id/pay",
    call: () => recordPayment(request("POST", "/api/payments/unknown/pay"), routeParams("unknown")),
  },
  { route: "GET /api/audit/export", call: () => exportAudit(request("GET", "/api/audit/export")) },
  { route: "POST /api/seed", call: () => runSeed(request("POST", "/api/seed")) },
  { route: "GET /api/karigars", call: () => listKarigars(request("GET", "/api/karigars")) },
  { route: "POST /api/karigars", call: () => addKarigarRoute(request("POST", "/api/karigars")) },
];

beforeAll(async () => {
  // The seed route checks its demo flag before auth; keep it open here so a
  // 401 can only mean "no session", never "demo disabled".
  vi.stubEnv("NEXT_PUBLIC_DEMO", "1");

  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: hoisted.url }, stdio: "pipe" }
  );

  await reseed(db);

  const ravi = await db.karigar.findFirstOrThrow({ where: { name: "Ravi Kumar" } });
  raviId = ravi.id;
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
  vi.unstubAllEnvs();
  if (fs.existsSync(dbFile)) fs.rmSync(dbFile, { force: true });
});

describe("P1-07 anonymous callers", () => {
  it.each(anonymousProbes)("$route rejects a request with no session (401)", async ({ call }) => {
    const res = await call();
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("Unauthorized");
  });
});

describe("P1-07 role-mismatched callers", () => {
  it("refuses the jeweller on the karigar-only confirm route (403)", async () => {
    const slip = await db.slip.findFirstOrThrow({ orderBy: { number: "asc" } });
    const res = await confirmSlip(
      request("POST", `/api/slips/${slip.id}/confirm`, jewellerCookie()),
      routeParams(slip.id)
    );
    expect(res.status).toBe(403);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("Forbidden");
  });

  it("refuses a karigar on the jeweller-only audit export (403)", async () => {
    const res = await exportAudit(request("GET", "/api/audit/export", karigarCookie(raviId)));
    expect(res.status).toBe(403);
  });

  it("refuses a karigar recording a payment (403)", async () => {
    const res = await recordPayment(
      request("POST", "/api/payments/unknown/pay", karigarCookie(raviId)),
      routeParams("unknown")
    );
    expect(res.status).toBe(403);
  });
});

// P2-05: a valid session is not enough any more. Every slip action carries an
// OTP signature, so an empty body must be refused before anything is written.
describe("P2-05 OTP enforcement", () => {
  it("POST /api/slips/[id]/confirm rejects a valid karigar session with no OTP (400)", async () => {
    const slip = await db.slip.findFirstOrThrow({
      where: { status: "ISSUED", karigarId: raviId },
    });
    const res = await confirmSlip(
      request("POST", `/api/slips/${slip.id}/confirm`, karigarCookie(raviId)),
      routeParams(slip.id)
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("OTP required");
    // Nothing moved: the slip is still waiting for his tap.
    const after = await db.slip.findUniqueOrThrow({ where: { id: slip.id } });
    expect(after.status).toBe("ISSUED");
  });

  it("POST /api/slips/[id]/approve rejects a valid jeweller session with no OTP (400)", async () => {
    const slip = await db.slip.findFirstOrThrow({ where: { status: "RETURNED", disputed: false } });
    const res = await approveSlip(
      request("POST", `/api/slips/${slip.id}/approve`, jewellerCookie()),
      routeParams(slip.id)
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe("OTP required");
    const after = await db.slip.findUniqueOrThrow({ where: { id: slip.id } });
    expect(after.jewellerApproved).toBe(false);
    expect(after.status).toBe("RETURNED");
  });
});

describe("P1-07 refiner token visibility", () => {
  it("omits refinerToken from a karigar's state response", async () => {
    const res = await readState(request("GET", "/api/state", karigarCookie(raviId)));
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slips: Array<Record<string, unknown>> };
    expect(body.slips.length).toBeGreaterThan(0);
    for (const slip of body.slips) {
      expect(Object.prototype.hasOwnProperty.call(slip, "refinerToken")).toBe(false);
    }
  });

  it("returns a refinerToken to the jeweller that never equals the publicToken", async () => {
    const res = await readState(request("GET", "/api/state", jewellerCookie()));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      slips: Array<{ publicToken: string | null; refinerToken?: string | null }>;
    };
    const withToken = body.slips.filter((s) => s.refinerToken);
    expect(withToken.length).toBeGreaterThan(0);
    for (const slip of withToken) {
      expect(slip.refinerToken).not.toBe(slip.publicToken);
    }
  });
});

// P4-05: a valid session is not enough either — malformed bodies are refused
// with 400 and details before any database write.
describe("P4-05 input validation", () => {
  it("refuses a negative weight on POST /api/slips (400)", async () => {
    const before = await db.slip.count();
    const res = await createSlip(
      new NextRequest("http://localhost/api/slips", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: jewellerCookie() },
        body: JSON.stringify({ weightGrams: -5 }),
      })
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string; details?: unknown };
    expect(body.error).toBe("Invalid input");
    expect(body.details).toBeTruthy();

    // Nothing was written.
    expect(await db.slip.count()).toBe(before);
  });

  it("refuses a malformed UPI reference on the pay route (400)", async () => {
    const res = await recordPayment(
      new NextRequest("http://localhost/api/payments/unknown/pay", {
        method: "POST",
        headers: { "content-type": "application/json", cookie: jewellerCookie() },
        body: JSON.stringify({ upiRef: "123" }),
      }),
      routeParams("unknown")
    );
    expect(res.status).toBe(400);
    const body = (await res.json()) as { error?: string; details?: unknown };
    expect(body.error).toBe("Invalid input");
    expect(body.details).toBeTruthy();
  });
});

// P2-04: the Message Log is readable by the jeweller. A plaintext code in it
// would hand one party the other's OTP, so outside demo mode the digits are
// masked; the DEMO SMS inbox keeps them for the judges.
describe("P2-04 notification hygiene", () => {
  it("masks OTP codes in /api/state notifications unless demo mode is on", async () => {
    await db.notificationLog.create({
      data: {
        channel: "DEMO_SMS",
        recipient: "9800000000",
        actor: `karigar:${raviId}`,
        text: "Tola OTP 424242 for confirm (valid 5 min). Do not share.",
      },
    });

    try {
      vi.stubEnv("NEXT_PUBLIC_DEMO", "0");
      const maskedRes = await readState(request("GET", "/api/state", jewellerCookie()));
      expect(maskedRes.status).toBe(200);
      const masked = (await maskedRes.json()) as { notifications: Array<{ text: string }> };
      const row = masked.notifications.find((n) => n.text.includes("Tola OTP"));
      expect(row).toBeDefined();
      expect(row!.text).not.toContain("424242");
      expect(row!.text).toContain("***");

      vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
      const demoRes = await readState(request("GET", "/api/state", jewellerCookie()));
      expect(demoRes.status).toBe(200);
      const demo = (await demoRes.json()) as { notifications: Array<{ text: string }> };
      expect(demo.notifications.some((n) => n.text.includes("424242"))).toBe(true);
    } finally {
      vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    }
  });
});
