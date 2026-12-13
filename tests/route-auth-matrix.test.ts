// P1-07: authorisation matrix. These run the real route handlers against a
// throwaway SQLite database, so the guards themselves are under test — not a
// mock of them. Two questions, answered for every sensitive route:
//   1. does an anonymous caller get 401?
//   2. does the wrong role get 403?
//
// P9-01: the matrix is no longer hand-maintained in isolation. Every
// `route.ts` under src/app/api and every `page.tsx` under src/app is discovered
// from the filesystem and must appear in ROUTE_CLASSIFICATION below, so a new
// endpoint cannot be added without also deciding who may call it.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMP ?? "/tmp";
  const file = `${tmp}/tola-auth-matrix-${process.pid}-${Date.now()}.db`.replace(/\\/g, "/");
  // P10-06e: routes that take no Request read the session from next/headers.
  // Empty by default, which behaves exactly like the unauthenticated fallback.
  return { url: `file:${file}`, sessionJar: { value: "" } };
});

vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: (name: string) =>
      hoisted.sessionJar.value ? { name, value: hoisted.sessionJar.value } : undefined,
  }),
}));

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db };
});

import { db } from "@/lib/db";
import { reseed } from "@/lib/tola";
import { signSession } from "@/lib/auth";
import { dictionaries, LANGUAGES } from "@/lib/i18n";
import { POST as createSlip } from "@/app/api/slips/route";
import { PATCH as patchSlip } from "@/app/api/slips/[id]/route";
import { POST as confirmSlip } from "@/app/api/slips/[id]/confirm/route";
import { POST as approveSlip } from "@/app/api/slips/[id]/approve/route";
import { POST as returnSlip } from "@/app/api/slips/[id]/return/route";
import { POST as disputeSlip } from "@/app/api/slips/[id]/dispute/route";
import { GET as readStatement } from "@/app/api/slips/[id]/statement/route";
import { GET as readReceipt } from "@/app/api/slips/[id]/receipt/route";
import { POST as wastageProposal } from "@/app/api/slips/[id]/wastage-proposal/route";
import { POST as acknowledgeScrap } from "@/app/api/slips/[id]/acknowledge-scrap/route";
import { POST as recordPayment } from "@/app/api/payments/[id]/pay/route";
import { POST as confirmPayment } from "@/app/api/payments/[id]/confirm/route";
import { GET as exportAudit } from "@/app/api/audit/export/route";
import { POST as runSeed } from "@/app/api/seed/route";
import { POST as runSeedScale } from "@/app/api/seed/scale/route";
import { GET as listKarigars, POST as addKarigarRoute } from "@/app/api/karigars/route";
import { GET as readState } from "@/app/api/state/route";
import { GET as readNotifications } from "@/app/api/notifications/route";
import { POST as requestOtp } from "@/app/api/otp/request/route";
import { GET as verifyLedger } from "@/app/api/ledger/verify/route";
import { POST as demoTamper } from "@/app/api/ledger/demo-tamper/route";
import { POST as togglePassport } from "@/app/api/karigar/passport/toggle/route";
import { POST as setOwnUpi } from "@/app/api/karigar/upi/route";
import { GET as fairWastage } from "@/app/api/agents/fairwastage/route";
import { POST as scribeAgent } from "@/app/api/agents/scribe/route";
import { POST as settlerAgent } from "@/app/api/agents/settler/route";
import { GET as watcherAgent } from "@/app/api/agents/watcher/route";
import { GET as statusAgent } from "@/app/api/agents/status/route";
import { POST as watcherRun } from "@/app/api/agents/watcher/run/route";
import { POST as readScale } from "@/app/api/scribe/scale/route";
import { POST as transcribe } from "@/app/api/scribe/whisper/route";
import { POST as whatsappChat } from "@/app/api/whatsapp/chat/route";
import { POST as demoSwitch } from "@/app/api/auth/demo-switch/route";

const dbFile = hoisted.url.replace(/^file:/, "");
let raviId = "";
/** Filled in beforeAll: the probe for a route that resolves its row first. */
const seeded = { paymentId: "" };

function request(method: "GET" | "POST" | "PATCH", path: string, cookie?: string) {
  const headers: Record<string, string> = {};
  if (method !== "GET") headers["content-type"] = "application/json";
  if (cookie) headers.cookie = cookie;
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers,
    ...(method !== "GET" ? { body: "{}" } : {}),
  });
}

/** Dynamic route handlers await `params` before their guard runs. */
const routeParams = (id: string) => ({ params: Promise.resolve({ id }) });

const jewellerCookie = () => `tola_session=${signSession({ role: "jeweller" })}`;
const karigarCookie = (karigarId: string) => `tola_session=${signSession({ role: "karigar", karigarId })}`;

// ---- P9-01: filesystem discovery -------------------------------------------
// No globbing library and no shell: fs.readdirSync + path.relative are enough
// for the App Router convention, and they behave the same on Windows.

const APP_DIR = path.join(process.cwd(), "src", "app");
const HTTP_METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"];

function walk(dir: string, files: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    // `_next`, `_components`, `node_modules`: not routable by convention.
    if (entry.name.startsWith("_") || entry.name === "node_modules") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, files);
    else files.push(full);
  }
  return files;
}

/** `src/app/api/slips/[id]/approve/route.ts` -> `/api/slips/[id]/approve` */
function routePathOf(file: string): string {
  const segments = path
    .relative(APP_DIR, path.dirname(file))
    .split(/[\\/]+/)
    .filter((s) => s && s !== "." && !(s.startsWith("(") && s.endsWith(")")));
  return `/${segments.join("/")}`;
}

/** Exported HTTP handlers, read as text so nothing has to be imported twice. */
function methodsOf(file: string): string[] {
  const source = fs.readFileSync(file, "utf8");
  const found = new Set<string>();
  for (const match of source.matchAll(/export\s+(?:async\s+)?function\s+([A-Z]+)\b/g)) {
    if (HTTP_METHODS.includes(match[1])) found.add(match[1]);
  }
  for (const match of source.matchAll(/export\s+const\s+([A-Z]+)\s*=/g)) {
    if (HTTP_METHODS.includes(match[1])) found.add(match[1]);
  }
  return [...found].sort();
}

const ALL_FILES = walk(APP_DIR);
const discoveredRoutes = ALL_FILES.filter((f) => path.basename(f) === "route.ts").map((file) => ({
  file,
  path: routePathOf(file),
  methods: methodsOf(file),
}));
const discoveredPages = ALL_FILES.filter((f) => path.basename(f) === "page.tsx").map((file) => ({
  file,
  path: routePathOf(file),
}));

type Access = "public" | "session" | "jeweller" | "karigar";

/**
 * Who may call what. `public` means no session is needed (the token *is* the
 * authorisation on the customer, refiner and status links). Every other access
 * level must have an anonymous probe below.
 */
const ROUTE_CLASSIFICATION: Array<{
  method: string;
  path: string;
  access: Access;
  note: string;
}> = [
  { method: "GET", path: "/api", access: "public", note: "hello-world smoke endpoint" },
  { method: "GET", path: "/api/agents/fairwastage", access: "session", note: "fair-wastage console" },
  { method: "POST", path: "/api/agents/scribe", access: "session", note: "scribe draft" },
  { method: "POST", path: "/api/agents/settler", access: "jeweller", note: "settler drafts a statement" },
  { method: "GET", path: "/api/agents/watcher", access: "session", note: "due-date alerts" },
  { method: "GET", path: "/api/agents/status", access: "session", note: "agent config flags" },
  // P10-06b: the cron bearer is the authorisation here, not a session.
  { method: "GET", path: "/api/agents/watcher/run", access: "public", note: "daily cron; Bearer CRON_SECRET" },
  { method: "GET", path: "/api/health", access: "public", note: "liveness/readiness probe" },
  { method: "POST", path: "/api/agents/watcher/run", access: "jeweller", note: "sends reminders" },
  { method: "GET", path: "/api/audit/export", access: "jeweller", note: "CSV, scoped to the session's shop" },
  { method: "GET", path: "/api/auth/login", access: "public", note: "shop picker" },
  { method: "POST", path: "/api/auth/login", access: "public", note: "PIN in, session out" },
  { method: "POST", path: "/api/auth/logout", access: "public", note: "clears the cookie" },
  { method: "POST", path: "/api/auth/demo-switch", access: "session", note: "jeweller or karigar session plus demo flag" },
  { method: "GET", path: "/api/auth/me", access: "public", note: "session probe; roster only in demo" },
  { method: "POST", path: "/api/karigar/passport/toggle", access: "karigar", note: "own consent only" },
  // P10-04: the karigar sets their own payout address; no jeweller may.
  { method: "POST", path: "/api/karigar/upi", access: "karigar", note: "own UPI id only" },
  { method: "GET", path: "/api/karigars", access: "session", note: "plan count" },
  { method: "POST", path: "/api/karigars", access: "jeweller", note: "adds a karigar" },
  { method: "POST", path: "/api/ledger/demo-tamper", access: "jeweller", note: "demo flag first, then jeweller" },
  { method: "GET", path: "/api/ledger/verify", access: "session", note: "chain verification" },
  { method: "GET", path: "/api/notifications", access: "session", note: "own actor only" },
  { method: "POST", path: "/api/otp/request", access: "session", note: "creates a challenge" },
  { method: "POST", path: "/api/payments/[id]/confirm", access: "karigar", note: "owning karigar only" },
  { method: "POST", path: "/api/payments/[id]/pay", access: "jeweller", note: "records the UPI reference" },
  { method: "POST", path: "/api/refiner", access: "public", note: "refiner token is the authorisation" },
  { method: "POST", path: "/api/scribe/scale", access: "session", note: "scale photo" },
  { method: "POST", path: "/api/scribe/whisper", access: "session", note: "voice note" },
  { method: "POST", path: "/api/seed", access: "jeweller", note: "demo flag first, then jeweller" },
  { method: "POST", path: "/api/seed/scale", access: "jeweller", note: "demo flag first, then jeweller" },
  { method: "POST", path: "/api/slips", access: "jeweller", note: "issues gold" },
  { method: "PATCH", path: "/api/slips/[id]", access: "jeweller", note: "customer details" },
  { method: "POST", path: "/api/slips/[id]/acknowledge-scrap", access: "jeweller", note: "OTP-signed acceptance of a refiner lot" },
  { method: "POST", path: "/api/slips/[id]/approve", access: "session", note: "side comes from the session" },
  { method: "POST", path: "/api/slips/[id]/confirm", access: "karigar", note: "owning karigar only" },
  { method: "POST", path: "/api/slips/[id]/dispute", access: "session", note: "either side, own shop" },
  { method: "POST", path: "/api/slips/[id]/return", access: "jeweller", note: "owning shop only" },
  { method: "GET", path: "/api/slips/[id]/statement", access: "session", note: "own slip or own shop" },
  { method: "GET", path: "/api/slips/[id]/receipt", access: "session", note: "signed receipt; own slip or own shop" },
  { method: "POST", path: "/api/slips/[id]/wastage-proposal", access: "session", note: "karigar proposes, jeweller answers" },
  { method: "GET", path: "/api/state", access: "session", note: "scoped to the session's shop or karigar" },
  { method: "GET", path: "/api/status/[token]", access: "public", note: "customer status link" },
  { method: "POST", path: "/api/whatsapp/chat", access: "session", note: "demo WhatsApp inbox" },
];

/** Pages are classified too, so a new screen has to state its audience. */
const PAGE_CLASSIFICATION: Array<{ path: string; access: Access; note: string }> = [
  { path: "/", access: "public", note: "login / dashboard shell" },
  { path: "/audit/export", access: "jeweller", note: "printable audit view" },
  { path: "/passport/[token]", access: "public", note: "karigar passport via its token" },
  { path: "/refiner/[token]", access: "public", note: "refiner link via its token" },
  { path: "/statement/[slipId]", access: "public", note: "same paper trail both sides see" },
  { path: "/statement/karigar/[karigarId]", access: "jeweller", note: "workshop statement" },
  { path: "/status/[token]", access: "public", note: "customer status link" },
];

/**
 * Every sensitive endpoint, called exactly as an anonymous browser would call
 * it: no cookie, so the guard must return before any database read.
 */
const anonymousProbes: Array<{ route: string; call: () => Promise<Response>; error?: string }> = [
  { route: "POST /api/auth/demo-switch", call: () => { vi.stubEnv("NEXT_PUBLIC_DEMO", "1"); return demoSwitch(request("POST", "/api/auth/demo-switch")); } },
  { route: "POST /api/agents/settler", call: () => settlerAgent(request("POST", "/api/agents/settler")) },
  { route: "GET /api/agents/fairwastage", call: () => fairWastage(request("GET", "/api/agents/fairwastage")) },
  { route: "POST /api/agents/scribe", call: () => scribeAgent(request("POST", "/api/agents/scribe")) },
  { route: "GET /api/agents/watcher", call: () => watcherAgent(request("GET", "/api/agents/watcher")) },
  { route: "GET /api/agents/status", call: () => statusAgent(request("GET", "/api/agents/status")) },
  { route: "POST /api/agents/watcher/run", call: () => watcherRun(request("POST", "/api/agents/watcher/run")) },
  { route: "GET /api/audit/export", call: () => exportAudit(request("GET", "/api/audit/export")) },
  { route: "POST /api/karigar/passport/toggle", call: () => togglePassport(request("POST", "/api/karigar/passport/toggle")) },
  { route: "POST /api/karigar/upi", call: () => setOwnUpi(request("POST", "/api/karigar/upi")) },
  { route: "GET /api/karigars", call: () => listKarigars(request("GET", "/api/karigars")) },
  { route: "POST /api/karigars", call: () => addKarigarRoute(request("POST", "/api/karigars")) },
  { route: "POST /api/ledger/demo-tamper", call: () => demoTamper(request("POST", "/api/ledger/demo-tamper")) },
  { route: "GET /api/ledger/verify", call: () => verifyLedger() },
  {
    route: "GET /api/notifications",
    call: () => readNotifications(request("GET", "/api/notifications")),
    error: "Unauthenticated",
  },
  {
    route: "POST /api/otp/request",
    call: () => requestOtp(request("POST", "/api/otp/request")),
    error: "Unauthenticated",
  },
  {
    // This route resolves the payment before the guard, so the probe needs a
    // real payment id; otherwise it would answer 404 and prove nothing.
    route: "POST /api/payments/[id]/confirm",
    call: () =>
      confirmPayment(
        request("POST", `/api/payments/${seeded.paymentId}/confirm`),
        routeParams(seeded.paymentId)
      ),
  },
  {
    route: "POST /api/payments/[id]/pay",
    call: () => recordPayment(request("POST", "/api/payments/unknown/pay"), routeParams("unknown")),
  },
  { route: "POST /api/scribe/scale", call: () => readScale(request("POST", "/api/scribe/scale")) },
  { route: "POST /api/scribe/whisper", call: () => transcribe(request("POST", "/api/scribe/whisper")) },
  { route: "POST /api/seed", call: () => runSeed(request("POST", "/api/seed")) },
  { route: "POST /api/seed/scale", call: () => runSeedScale(request("POST", "/api/seed/scale")) },
  { route: "POST /api/slips", call: () => createSlip(request("POST", "/api/slips")) },
  {
    route: "PATCH /api/slips/[id]",
    call: () => patchSlip(request("PATCH", "/api/slips/unknown"), routeParams("unknown")),
  },
  {
    route: "POST /api/slips/[id]/acknowledge-scrap",
    call: () =>
      acknowledgeScrap(
        request("POST", "/api/slips/unknown/acknowledge-scrap"),
        routeParams("unknown")
      ),
  },
  {
    route: "POST /api/slips/[id]/approve",
    call: () => approveSlip(request("POST", "/api/slips/unknown/approve"), routeParams("unknown")),
  },
  {
    route: "POST /api/slips/[id]/confirm",
    call: () => confirmSlip(request("POST", "/api/slips/unknown/confirm"), routeParams("unknown")),
  },
  {
    route: "POST /api/slips/[id]/dispute",
    call: () => disputeSlip(request("POST", "/api/slips/unknown/dispute"), routeParams("unknown")),
  },
  {
    route: "POST /api/slips/[id]/return",
    call: () => returnSlip(request("POST", "/api/slips/unknown/return"), routeParams("unknown")),
  },
  {
    route: "GET /api/slips/[id]/statement",
    call: () => readStatement(request("GET", "/api/slips/unknown/statement"), routeParams("unknown")),
  },
  {
    route: "GET /api/slips/[id]/receipt",
    call: () => readReceipt(request("GET", "/api/slips/unknown/receipt"), routeParams("unknown")),
  },
  {
    route: "POST /api/slips/[id]/wastage-proposal",
    call: () => wastageProposal(request("POST", "/api/slips/unknown/wastage-proposal"), routeParams("unknown")),
  },
  { route: "GET /api/state", call: () => readState(request("GET", "/api/state")) },
  { route: "POST /api/whatsapp/chat", call: () => whatsappChat(request("POST", "/api/whatsapp/chat")) },
];

beforeAll(async () => {
  // The seed and demo-tamper routes check their demo flag before auth; keep it
  // open here so a 401 can only mean "no session", never "demo disabled".
  vi.stubEnv("NEXT_PUBLIC_DEMO", "1");

  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: hoisted.url }, stdio: "pipe" }
  );

  await reseed(db);

  const ravi = await db.karigar.findFirstOrThrow({ where: { name: "Ravi Kumar" } });
  raviId = ravi.id;
  const payment = await db.payment.findFirstOrThrow({ orderBy: { createdAt: "asc" } });
  seeded.paymentId = payment.id;
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
  vi.unstubAllEnvs();
  if (fs.existsSync(dbFile)) fs.rmSync(dbFile, { force: true });
});

// P9-01: the guard against a new endpoint quietly skipping the matrix.
describe("P9-01 route auto-discovery", () => {
  it("classifies every route.ts under src/app/api", () => {
    const classified = new Set(ROUTE_CLASSIFICATION.map((r) => `${r.method} ${r.path}`));
    const unclassified = discoveredRoutes.flatMap((route) =>
      route.methods
        .filter((method) => !classified.has(`${method} ${route.path}`))
        .map((method) => `${method} ${route.path}`)
    );
    if (unclassified.length) {
      throw new Error(
        `Unclassified route found: ${unclassified.join(", ")}. Please add it to the auth matrix.`
      );
    }
    expect(unclassified).toEqual([]);
  });

  it("classifies every page.tsx under src/app", () => {
    const classified = new Set(PAGE_CLASSIFICATION.map((p) => p.path));
    const unclassified = discoveredPages.filter((page) => !classified.has(page.path));
    if (unclassified.length) {
      throw new Error(
        `Unclassified route found: ${unclassified
          .map((p) => p.path)
          .join(", ")}. Please add it to the auth matrix.`
      );
    }
    expect(unclassified.map((p) => p.path)).toEqual([]);
  });

  it("keeps no stale route classification (the file still exists)", () => {
    const present = new Set(
      discoveredRoutes.flatMap((route) => route.methods.map((m) => `${m} ${route.path}`))
    );
    const stale = ROUTE_CLASSIFICATION.map((r) => `${r.method} ${r.path}`).filter(
      (key) => !present.has(key)
    );
    expect(stale).toEqual([]);
  });

  it("keeps no stale page classification (the file still exists)", () => {
    const present = new Set(discoveredPages.map((p) => p.path));
    const stale = PAGE_CLASSIFICATION.map((p) => p.path).filter((p) => !present.has(p));
    expect(stale).toEqual([]);
  });

  it("probes every non-public API method anonymously", () => {
    const probed = new Set(anonymousProbes.map((p) => p.route));
    const unprobed = ROUTE_CLASSIFICATION.filter(
      (r) => r.access !== "public" && !probed.has(`${r.method} ${r.path}`)
    ).map((r) => `${r.method} ${r.path}`);
    if (unprobed.length) {
      throw new Error(
        `Unclassified route found: ${unprobed.join(", ")}. Please add it to the auth matrix.`
      );
    }
    expect(unprobed).toEqual([]);
  });

  it("only probes routes that are classified as non-public", () => {
    const byKey = new Map(ROUTE_CLASSIFICATION.map((r) => [`${r.method} ${r.path}`, r.access]));
    const stray = anonymousProbes
      .filter((probe) => {
        const access = byKey.get(probe.route);
        return access === undefined || access === "public";
      })
      .map((probe) => probe.route);
    expect(stray).toEqual([]);
  });
});

describe("P1-07 anonymous callers", () => {
  it.each(anonymousProbes)("$route rejects a request with no session (401)", async ({ call, error }) => {
    const res = await call();
    expect(res.status).toBe(401);
    const body = (await res.json()) as { error?: string };
    expect(body.error).toBe(error ?? "Unauthorized");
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

// P9-01: a valid session is not enough on the demo routes either. They are
// gated twice — demo flag first, jeweller session second — and the order is
// itself under test, because it decides whether an anonymous caller learns
// whether demo mode exists.
describe("P9-01 seed gating", () => {
  it("refuses a valid jeweller session when demo mode is off (403)", async () => {
    const before = await db.slip.count();
    vi.stubEnv("NEXT_PUBLIC_DEMO", "0");
    try {
      for (const [path, handler] of [
        ["/api/seed", runSeed],
        ["/api/seed/scale", runSeedScale],
      ] as const) {
        const res = await handler(request("POST", path, jewellerCookie()));
        expect(res.status).toBe(403);
        expect((await res.json()) as { error?: string }).toMatchObject({
          error: "Demo mode disabled",
        });
      }
      // Refused before it ran: the demo story is untouched.
      expect(await db.slip.count()).toBe(before);
    } finally {
      vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    }
  });

  it("answers 403 (not 401) to an anonymous caller when demo mode is off", async () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "0");
    try {
      for (const [path, handler] of [
        ["/api/seed", runSeed],
        ["/api/seed/scale", runSeedScale],
      ] as const) {
        const res = await handler(request("POST", path));
        expect(res.status).toBe(403);
      }
    } finally {
      vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    }
  });

  it("refuses a karigar session even in demo mode (403)", async () => {
    for (const [path, handler] of [
      ["/api/seed", runSeed],
      ["/api/seed/scale", runSeedScale],
    ] as const) {
      const res = await handler(request("POST", path, karigarCookie(raviId)));
      expect(res.status).toBe(403);
      expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });
    }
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

// P2-04 / P10-02b: the Message Log is per shop. A code written for Sri Lakshmi
// must never reach Mumbai Gold's session; digits are still masked outside demo
// mode for the shop that does own the row.
describe("P2-04 notification hygiene", () => {
  it("scopes the message log to the shop it was written for", async () => {
    const sriLakshmi = await db.jeweller.findFirstOrThrow({
      where: { name: "Sri Lakshmi Jewellers" },
    });
    const mumbai = await db.jeweller.findFirstOrThrow({ where: { name: "Mumbai Gold Palace" } });

    // Clear this shop's earlier rows so "sees nothing" is unambiguous.
    await db.notificationLog.deleteMany({ where: { actor: `jeweller:${mumbai.id}` } });

    await db.notificationLog.create({
      data: {
        channel: "DEMO_SMS",
        recipient: "9800000000",
        actor: `jeweller:${sriLakshmi.id}`,
        text: "Tola OTP 424242 for confirm (valid 5 min). Do not share.",
      },
    });

    const sriCookie = `tola_session=${signSession({
      role: "jeweller",
      jewellerId: sriLakshmi.id,
    })}`;

    try {
      vi.stubEnv("NEXT_PUBLIC_DEMO", "0");

      const otherRes = await readState(request("GET", "/api/state", jewellerCookie()));
      expect(otherRes.status).toBe(200);
      expect(
        ((await otherRes.json()) as { notifications: unknown[] }).notifications
      ).toEqual([]);

      const ownRes = await readState(request("GET", "/api/state", sriCookie));
      expect(ownRes.status).toBe(200);
      const own = (await ownRes.json()) as { notifications: Array<{ text: string }> };
      const row = own.notifications.find((n) => n.text.includes("Tola OTP"));
      expect(row).toBeDefined();
      expect(row!.text).not.toContain("424242");
      expect(row!.text).toContain("***");

      vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
      const demoRes = await readState(request("GET", "/api/state", sriCookie));
      expect(demoRes.status).toBe(200);
      const demo = (await demoRes.json()) as { notifications: Array<{ text: string }> };
      expect(demo.notifications.some((n) => n.text.includes("424242"))).toBe(true);
    } finally {
      vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    }
  });
});

// P10-06e: the handler projects only the columns it selects, and
// verifyLedgerChain recomputes the hash from those columns. A select that drops
// hashVersion makes every v2 entry look like a v1 one, so a clean chain reports
// a break at seq 1 while the database is fine.
describe("P10-06e GET /api/ledger/verify projects every field the hash needs", () => {
  it("verifies a clean chain of v2 entries instead of reporting a break at seq 1", async () => {
    await reseed(db);

    const rows = await db.ledgerEntry.findMany({
      orderBy: { seq: "asc" },
      select: { seq: true, hashVersion: true },
    });
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.some((r) => r.hashVersion === 2)).toBe(true);

    hoisted.sessionJar.value = signSession({ role: "jeweller" });
    try {
      const res = await verifyLedger();
      expect(res.status).toBe(200);
      const body = (await res.json()) as { ok: boolean; checked: number; brokenAtSeq?: number };
      expect(body).toEqual({ ok: true, checked: rows.length });
    } finally {
      hoisted.sessionJar.value = "";
    }
  });
});

// P11-01a: the signed receipt is the proof either side can keep. It must be
// scoped exactly like the statement: the owning shop's jeweller or the karigar
// the slip belongs to, never another shop's session.
describe("P11-01a GET /api/slips/[id]/receipt", () => {
  it("refuses a jeweller from another shop (403)", async () => {
    const ownShop = await db.jeweller.findFirstOrThrow({ orderBy: { name: "asc" } });
    const otherShop = await db.jeweller.findFirstOrThrow({ where: { id: { not: ownShop.id } } });
    const slip = await db.slip.findFirstOrThrow({ where: { jewellerId: ownShop.id } });
    const cookie = `tola_session=${signSession({
      role: "jeweller",
      jewellerId: otherShop.id,
    })}`;

    const res = await readReceipt(
      request("GET", `/api/slips/${slip.id}/receipt`, cookie),
      routeParams(slip.id)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });
  });

  it("returns a signed receipt to the owning jeweller (200)", async () => {
    const shop = await db.jeweller.findFirstOrThrow({ orderBy: { name: "asc" } });
    const slip = await db.slip.findFirstOrThrow({ where: { jewellerId: shop.id } });
    const cookie = `tola_session=${signSession({ role: "jeweller", jewellerId: shop.id })}`;

    const res = await readReceipt(
      request("GET", `/api/slips/${slip.id}/receipt`, cookie),
      routeParams(slip.id)
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      slipNumber: number;
      signature: string;
      verified: boolean;
      receipt: { slipNumber: number; headSeq: number | null; headHash: string };
    };
    expect(body.slipNumber).toBe(slip.number);
    expect(body.receipt.slipNumber).toBe(slip.number);
    expect(body.receipt.headHash).toMatch(/^[0-9a-f]{64}$|^GENESIS$/);
    expect(body.signature).toMatch(/^[0-9a-f]{64}$/);
    expect(body.verified).toBe(true);
  });

  it("returns a signed receipt to the owning karigar (200)", async () => {
    // Read the owner from the slip itself: earlier tests reseed, so the karigar
    // id captured in beforeAll may belong to a row that no longer exists.
    const slip = await db.slip.findFirstOrThrow({ orderBy: { number: "asc" } });

    const res = await readReceipt(
      request("GET", `/api/slips/${slip.id}/receipt`, karigarCookie(slip.karigarId)),
      routeParams(slip.id)
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { slipNumber: number; verified: boolean };
    expect(body.slipNumber).toBe(slip.number);
    expect(body.verified).toBe(true);
  });
});

// P11-01a: the Verify Chain and receipt copy must exist in all three languages,
// otherwise the parity of the dictionaries would be silently broken by a UI key.
describe("P11-01a ledger and receipt copy", () => {
  const KEYS = [
    "ledger.verify",
    "ledger.ok",
    "ledger.broken",
    "receipt.title",
    "receipt.download",
    "receipt.verify",
  ] as const;

  it("defines every new key in en, hi and kn", () => {
    for (const key of KEYS) {
      for (const language of LANGUAGES) {
        expect(dictionaries[language][key], `${language} · ${key}`).toBeTruthy();
      }
    }
  });

  it("translates the verify action instead of copying the English label", () => {
    expect(dictionaries.hi["ledger.verify"]).not.toBe(dictionaries.en["ledger.verify"]);
    expect(dictionaries.kn["ledger.verify"]).not.toBe(dictionaries.en["ledger.verify"]);
  });
});

// P11-06: agent status endpoint exposes only booleans.
describe("P11-06 GET /api/agents/status", () => {
  it("returns 200 with the four config booleans for a jeweller", async () => {
    const res = await statusAgent(request("GET", "/api/agents/status", jewellerCookie()));
    expect(res.status).toBe(200);
    const body = (await res.json()) as {
      fairwastage: boolean;
      scribe: boolean;
      watcher: boolean;
      settler: boolean;
    };
    expect(typeof body.fairwastage).toBe("boolean");
    expect(typeof body.scribe).toBe("boolean");
    expect(typeof body.watcher).toBe("boolean");
    expect(typeof body.settler).toBe("boolean");
  });
});
