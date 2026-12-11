// P9-01: tenant isolation. Two shops share one database, so every route that
// reads or writes a slip has to prove that shop A's session can neither see nor
// touch shop B's rows. These run the real handlers against a throwaway SQLite
// database, with both shops, three karigars and thirteen slips seeded.
import fs from "node:fs";
import { execFileSync } from "node:child_process";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

const hoisted = vi.hoisted(() => {
  const tmp = process.env.TEMP ?? process.env.TMP ?? "/tmp";
  const file = `${tmp}/tola-tenants-${process.pid}-${Date.now()}.db`.replace(/\\/g, "/");
  return { url: `file:${file}` };
});

vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db };
});

import { db } from "@/lib/db";
import { reseed, verifyLedgerChain } from "@/lib/tola";
import { signSession } from "@/lib/auth";
import { GET as readState } from "@/app/api/state/route";
import { POST as approveSlip } from "@/app/api/slips/[id]/approve/route";
import { POST as returnSlip } from "@/app/api/slips/[id]/return/route";
import { POST as disputeSlip } from "@/app/api/slips/[id]/dispute/route";
import { PATCH as patchSlip } from "@/app/api/slips/[id]/route";
import { GET as readStatement } from "@/app/api/slips/[id]/statement/route";
import { POST as payPayment } from "@/app/api/payments/[id]/pay/route";
import { GET as exportAudit } from "@/app/api/audit/export/route";
import { GET as readWatcher } from "@/app/api/agents/watcher/route";
import { POST as runScribe } from "@/app/api/agents/scribe/route";
import { POST as acknowledgeScrap } from "@/app/api/slips/[id]/acknowledge-scrap/route";
import { POST as addKarigarRoute } from "@/app/api/karigars/route";
import { POST as runSeed } from "@/app/api/seed/route";
import { POST as runSeedScale } from "@/app/api/seed/scale/route";
import { POST as demoTamper } from "@/app/api/ledger/demo-tamper/route";

const dbFile = hoisted.url.replace(/^file:/, "");

const seeded = {
  /** "sri-lakshmi": slips #211–#214. */
  sriLakshmiId: "",
  /** "mumbai-gold": slips #215–#223. */
  mumbaiGoldId: "",
  raviId: "",
  meenaId: "",
  /** A karigar who exists but has never been issued gold. */
  unlinkedId: "",
  sriLakshmiSlipId: "",
  sriLakshmiPaymentId: "",
  sriLakshmiCustomerName: "",
  mumbaiGoldSlipId: "",
  workingSlipId: "",
};

type StateBody = {
  jeweller: { name: string };
  slips: Array<{ number: number; jewellerId: string | null }>;
  karigars: Array<{ id: string; name: string }>;
  ledger: Array<{ slipId: string | null }>;
  agentRuns: Array<{ id: string; agent: string; jewellerId: string | null }>;
  notifications: Array<{ id: string; actor: string; text: string }>;
  stats: { openSlips: number; goldOut: number };
};

function call(
  method: "GET" | "POST" | "PATCH",
  path: string,
  cookie: string,
  body?: Record<string, unknown>
) {
  const headers: Record<string, string> = { cookie };
  if (body !== undefined) headers["content-type"] = "application/json";
  return new NextRequest(`http://localhost${path}`, {
    method,
    headers,
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
}

const routeParams = (id: string) => ({ params: Promise.resolve({ id }) });
const asJeweller = (jewellerId: string) =>
  `tola_session=${signSession({ role: "jeweller", jewellerId })}`;
const asKarigar = (karigarId: string) =>
  `tola_session=${signSession({ role: "karigar", karigarId })}`;

async function stateFor(cookie: string): Promise<StateBody> {
  const res = await readState(call("GET", "/api/state", cookie));
  expect(res.status).toBe(200);
  return (await res.json()) as StateBody;
}

const numbers = (state: StateBody) => state.slips.map((s) => s.number).sort((a, b) => a - b);

/** First CSV column of every data row — the slip numbers in the export. */
function slipNumbersIn(csv: string): number[] {
  return csv
    .split(/\r?\n/)
    .filter((line) => /^\d+,/.test(line))
    .map((line) => Number(line.split(",")[0]));
}

beforeAll(async () => {
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: hoisted.url }, stdio: "pipe" }
  );

  await reseed(db);

  const sriLakshmi = await db.jeweller.findFirstOrThrow({
    where: { name: "Sri Lakshmi Jewellers" },
  });
  const mumbaiGold = await db.jeweller.findFirstOrThrow({ where: { name: "Mumbai Gold Palace" } });
  seeded.sriLakshmiId = sriLakshmi.id;
  seeded.mumbaiGoldId = mumbaiGold.id;

  seeded.raviId = (await db.karigar.findFirstOrThrow({ where: { name: "Ravi Kumar" } })).id;
  seeded.meenaId = (await db.karigar.findFirstOrThrow({ where: { name: "Meena Naik" } })).id;

  seeded.sriLakshmiSlipId = (
    await db.slip.findFirstOrThrow({ where: { number: 214 } })
  ).id;
  seeded.mumbaiGoldSlipId = (await db.slip.findFirstOrThrow({ where: { number: 215 } })).id;
  seeded.workingSlipId = (await db.slip.findFirstOrThrow({ where: { number: 213 } })).id;

  // #211 is Sri Lakshmi's paid slip: it carries the payment the cross-tenant
  // "pay" attempt below aims at.
  const paid211 = await db.slip.findFirstOrThrow({ where: { number: 211 } });
  seeded.sriLakshmiPaymentId = (
    await db.payment.findFirstOrThrow({ where: { slipId: paid211.id } })
  ).id;
  const slip214 = await db.slip.findUniqueOrThrow({ where: { id: seeded.sriLakshmiSlipId } });
  seeded.sriLakshmiCustomerName = slip214.customerName ?? "";

  seeded.unlinkedId = (
    await db.karigar.create({
      data: {
        name: "Unlinked Karigar",
        phone: "+91 90000 00000",
        speciality: "Ring sizing",
        city: "Mysuru",
      },
    })
  ).id;
}, 120_000);

afterAll(async () => {
  await db.$disconnect();
  if (fs.existsSync(dbFile)) fs.rmSync(dbFile, { force: true });
});

describe("P9-01 jeweller read isolation", () => {
  it("shows Sri Lakshmi only its own slips (#211–#214)", async () => {
    const state = await stateFor(asJeweller(seeded.sriLakshmiId));
    expect(numbers(state)).toEqual([211, 212, 213, 214]);
    for (const slip of state.slips) {
      expect(slip.jewellerId).toBe(seeded.sriLakshmiId);
    }
    expect(state.jeweller.name).toBe("Sri Lakshmi Jewellers");
    // The ledger view is scoped by the same slip set.
    const ownSlipIds = new Set(
      (await db.slip.findMany({ where: { jewellerId: seeded.sriLakshmiId }, select: { id: true } })).map(
        (s) => s.id
      )
    );
    for (const entry of state.ledger) {
      if (entry.slipId) expect(ownSlipIds.has(entry.slipId)).toBe(true);
    }
  });

  it("shows Mumbai Gold only its own slips (#215–#223)", async () => {
    const state = await stateFor(asJeweller(seeded.mumbaiGoldId));
    expect(numbers(state)).toEqual([215, 216, 217, 218, 219, 220, 221, 222, 223]);
    for (const slip of state.slips) {
      expect(slip.jewellerId).toBe(seeded.mumbaiGoldId);
    }
    expect(state.jeweller.name).toBe("Mumbai Gold Palace");
    // The headline gold figure is this shop's own open slips, nothing from the other.
    const ownOpen = await db.slip.findMany({
      where: {
        jewellerId: seeded.mumbaiGoldId,
        status: { in: ["ISSUED", "WORKING"] },
      },
      select: { weightGrams: true },
    });
    const expectedGold =
      Math.round(ownOpen.reduce((sum, s) => sum + s.weightGrams, 0) * 100) / 100;
    expect(state.stats.goldOut).toBe(expectedGold);
  });
});

describe("P9-01 jeweller write isolation", () => {
  it("refuses Mumbai Gold approving Sri Lakshmi's slip (403)", async () => {
    const res = await approveSlip(
      call("POST", `/api/slips/${seeded.sriLakshmiSlipId}/approve`, asJeweller(seeded.mumbaiGoldId), {
        side: "jeweller",
      }),
      routeParams(seeded.sriLakshmiSlipId)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });

    const slip = await db.slip.findUniqueOrThrow({ where: { id: seeded.sriLakshmiSlipId } });
    expect(slip.jewellerApproved).toBe(false);
    expect(slip.jewellerApprovedAt).toBeNull();
  });

  it("refuses Mumbai Gold recording a return on Sri Lakshmi's slip (403)", async () => {
    const res = await returnSlip(
      call("POST", `/api/slips/${seeded.workingSlipId}/return`, asJeweller(seeded.mumbaiGoldId), {
        pieceWeightGrams: 18,
        scrapWeightGrams: 0.1,
      }),
      routeParams(seeded.workingSlipId)
    );
    expect(res.status).toBe(403);

    const slip = await db.slip.findUniqueOrThrow({ where: { id: seeded.workingSlipId } });
    expect(slip.status).toBe("WORKING");
    expect(slip.pieceWeightGrams).toBeNull();
  });

  it("refuses Mumbai Gold flagging a dispute on Sri Lakshmi's slip (403)", async () => {
    const res = await disputeSlip(
      call("POST", `/api/slips/${seeded.workingSlipId}/dispute`, asJeweller(seeded.mumbaiGoldId), {
        note: "not mine",
      }),
      routeParams(seeded.workingSlipId)
    );
    expect(res.status).toBe(403);

    const slip = await db.slip.findUniqueOrThrow({ where: { id: seeded.workingSlipId } });
    expect(slip.disputed).toBe(false);
  });
});

describe("P9-01 export isolation", () => {
  it("refuses Mumbai Gold the statement API of Sri Lakshmi's slip (403)", async () => {
    const res = await readStatement(
      call("GET", `/api/slips/${seeded.sriLakshmiSlipId}/statement`, asJeweller(seeded.mumbaiGoldId)),
      routeParams(seeded.sriLakshmiSlipId)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });
  });

  it("still gives Sri Lakshmi its own statement (200)", async () => {
    const res = await readStatement(
      call("GET", `/api/slips/${seeded.sriLakshmiSlipId}/statement`, asJeweller(seeded.sriLakshmiId)),
      routeParams(seeded.sriLakshmiSlipId)
    );
    expect(res.status).toBe(200);
    expect((await res.json()) as { slip: { number: number } }).toMatchObject({
      slip: { number: 214 },
    });
  });

  it("scopes the audit CSV to the calling shop", async () => {
    const sriLakshmiRes = await exportAudit(
      call("GET", "/api/audit/export", asJeweller(seeded.sriLakshmiId))
    );
    expect(sriLakshmiRes.status).toBe(200);
    const sriLakshmiCsv = await sriLakshmiRes.text();
    expect(slipNumbersIn(sriLakshmiCsv)).toEqual([211, 212, 213, 214]);
    expect(sriLakshmiCsv).not.toMatch(/^215,/m);

    const mumbaiRes = await exportAudit(
      call("GET", "/api/audit/export", asJeweller(seeded.mumbaiGoldId))
    );
    expect(mumbaiRes.status).toBe(200);
    const mumbaiCsv = await mumbaiRes.text();
    expect(slipNumbersIn(mumbaiCsv)).toEqual([215, 216, 217, 218, 219, 220, 221, 222, 223]);
    expect(mumbaiCsv).not.toMatch(/^(211|212|213|214),/m);
  });
});

describe("P9-02 remaining cross-tenant leaks", () => {
  it("refuses Mumbai Gold rewriting the customer on Sri Lakshmi's slip (403)", async () => {
    const res = await patchSlip(
      call("PATCH", `/api/slips/${seeded.sriLakshmiSlipId}`, asJeweller(seeded.mumbaiGoldId), {
        customerName: "Hijacked Name",
        customerPhone: "+91 99999 99999",
      }),
      routeParams(seeded.sriLakshmiSlipId)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });

    const slip = await db.slip.findUniqueOrThrow({ where: { id: seeded.sriLakshmiSlipId } });
    expect(slip.customerName).toBe(seeded.sriLakshmiCustomerName);
    expect(slip.customerPhone).not.toBe("+91 99999 99999");
  });

  it("refuses Mumbai Gold recording a UPI reference on Sri Lakshmi's payment (403)", async () => {
    const before = await db.payment.findUniqueOrThrow({
      where: { id: seeded.sriLakshmiPaymentId },
    });

    const res = await payPayment(
      call("POST", `/api/payments/${seeded.sriLakshmiPaymentId}/pay`, asJeweller(seeded.mumbaiGoldId), {
        upiRef: "410011112222",
      }),
      routeParams(seeded.sriLakshmiPaymentId)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });

    const after = await db.payment.findUniqueOrThrow({ where: { id: seeded.sriLakshmiPaymentId } });
    expect(after.upiRef).toBe(before.upiRef);
    expect(after.status).toBe(before.status);
  });

  it("shows each jeweller only their own AgentRun trace", async () => {
    const run = await db.agentRun.create({
      data: {
        jewellerId: seeded.sriLakshmiId,
        agent: "Settler",
        input: "Slip #212 · Jhumkas (1 pair)",
        decision: "rule · Rs 3270",
        provider: "rule",
        latencyMs: 12,
        fallback: true,
      },
    });

    const other = await stateFor(asJeweller(seeded.mumbaiGoldId));
    expect(other.agentRuns.map((r) => r.id)).not.toContain(run.id);
    expect(other.agentRuns).toEqual([]);

    const owner = await stateFor(asJeweller(seeded.sriLakshmiId));
    expect(owner.agentRuns.map((r) => r.id)).toContain(run.id);
    for (const r of owner.agentRuns) {
      expect(r.jewellerId).toBe(seeded.sriLakshmiId);
    }
  });
});

describe("P9-01 karigar across shops", () => {
  it("shows a karigar her slips from both shops, each still tagged with its owner", async () => {
    const state = await stateFor(asKarigar(seeded.meenaId));
    // Meena worked for both shops: #212 (Sri Lakshmi) and #215, #218, #223 (Mumbai Gold).
    expect(numbers(state)).toEqual([212, 215, 218, 223]);

    const owners = new Map(state.slips.map((s) => [s.number, s.jewellerId]));
    expect(owners.get(212)).toBe(seeded.sriLakshmiId);
    expect(owners.get(215)).toBe(seeded.mumbaiGoldId);
    expect(owners.get(218)).toBe(seeded.mumbaiGoldId);
    expect(owners.get(223)).toBe(seeded.mumbaiGoldId);
    // Both shops are represented, and the roster is just her.
    expect(new Set(owners.values()).size).toBe(2);
    expect(state.karigars.map((k) => k.id)).toEqual([seeded.meenaId]);
  });

  it("shows a karigar with no slips an empty workshop", async () => {
    const state = await stateFor(asKarigar(seeded.unlinkedId));
    expect(state.slips).toEqual([]);
    expect(state.ledger).toEqual([]);
    expect(state.karigars.map((k) => k.id)).toEqual([seeded.unlinkedId]);
    expect(state.stats.openSlips).toBe(0);
    expect(state.stats.goldOut).toBe(0);
  });
});

describe("P10-02 agent routes and notifications (N1, N2, N4)", () => {
  // Keep the agent routes deterministic: with no provider key they use their
  // rule fallback instead of calling out to Lyzr/OpenAI.
  beforeAll(() => {
    vi.stubEnv("LYZR_API_KEY", "");
    vi.stubEnv("OPENAI_API_KEY", "");
  });
  afterAll(() => {
    vi.unstubAllEnvs();
  });

  it("refuses a karigar calling the Watcher agent (403)", async () => {
    const res = await readWatcher(
      call("GET", "/api/agents/watcher", asKarigar(seeded.raviId))
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });
  });

  it("gives Mumbai Gold only its own shop's Watcher alerts", async () => {
    const res = await readWatcher(
      call("GET", "/api/agents/watcher", asJeweller(seeded.mumbaiGoldId))
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { alerts: Array<{ slipNumber: number }> };
    expect(body.alerts.length).toBeGreaterThan(0);
    const own = await db.slip.findMany({
      where: { jewellerId: seeded.mumbaiGoldId },
      select: { number: true },
    });
    const ownNumbers = new Set(own.map((s) => s.number));
    for (const alert of body.alerts) {
      expect(ownNumbers.has(alert.slipNumber)).toBe(true);
    }
  });

  it("refuses a jeweller approving a slip with no owning shop (403)", async () => {
    const orphan = await db.slip.create({
      data: {
        number: 9901,
        karigarId: seeded.raviId,
        jewellerId: null,
        weightGrams: 5,
        purity: "22K",
        job: "Orphan slip",
        dueDate: new Date(Date.now() + 3 * 86400000),
        wastageAgreedPct: 3,
        status: "RETURNED",
        pieceWeightGrams: 4.9,
        scrapWeightGrams: 0.05,
        wastageActualPct: 1,
      },
    });

    const res = await approveSlip(
      call("POST", `/api/slips/${orphan.id}/approve`, asJeweller(seeded.sriLakshmiId), {
        side: "jeweller",
      }),
      routeParams(orphan.id)
    );
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({ error: "Forbidden" });

    const after = await db.slip.findUniqueOrThrow({ where: { id: orphan.id } });
    expect(after.jewellerApproved).toBe(false);
    expect(after.jewellerApprovedAt).toBeNull();
  });

  it("lets a karigar parse a sentence but matches only their own name", async () => {
    // Scribe stays usable for both roles (invariant 3), but a karigar's
    // dropdown holds only them, so another karigar's name is not matched.
    const text = "25.4 grams 22K necklace set for Ravi Kumar due 12 Nov";

    const asMeena = await runScribe(
      call("POST", "/api/agents/scribe", asKarigar(seeded.meenaId), { text })
    );
    expect(asMeena.status).toBe(200);
    const meenaBody = (await asMeena.json()) as { karigarId: string | null; parsed: { weight?: number } };
    expect(meenaBody.karigarId).toBeNull();
    expect(meenaBody.parsed.weight).toBe(25.4);

    const asRavi = await runScribe(
      call("POST", "/api/agents/scribe", asKarigar(seeded.raviId), { text })
    );
    expect(asRavi.status).toBe(200);
    const raviBody = (await asRavi.json()) as { karigarId: string | null };
    expect(raviBody.karigarId).toBe(seeded.raviId);
  });

  it("keeps the Scribe dropdown to the jeweller's own karigars", async () => {
    // A person outside Mumbai Gold's roster must not be matched by name.
    const outsider = await db.karigar.findUniqueOrThrow({ where: { id: seeded.unlinkedId } });
    const res = await runScribe(
      call("POST", "/api/agents/scribe", asJeweller(seeded.mumbaiGoldId), {
        text: `25.4 grams 22K necklace set for ${outsider.name} due 12 Nov`,
      })
    );
    expect(res.status).toBe(200);
    const body = (await res.json()) as { karigarId: string | null };
    expect(body.karigarId).toBeNull();
  });

  it("refuses a jeweller touching a slip with no owning shop on every route", async () => {
    const orphan = await db.slip.create({
      data: {
        number: 9902,
        karigarId: seeded.raviId,
        jewellerId: null,
        weightGrams: 5,
        purity: "22K",
        job: "Orphan slip 2",
        dueDate: new Date(Date.now() + 3 * 86400000),
        wastageAgreedPct: 3,
        status: "RETURNED",
        pieceWeightGrams: 4.9,
        scrapWeightGrams: 0.05,
        wastageActualPct: 1,
      },
    });
    const cookie = asJeweller(seeded.sriLakshmiId);
    const before = await db.slip.findUniqueOrThrow({ where: { id: orphan.id } });

    const patched = await patchSlip(
      call("PATCH", `/api/slips/${orphan.id}`, cookie, { customerName: "Hijacked Name" }),
      routeParams(orphan.id)
    );
    expect(patched.status).toBe(403);

    const statement = await readStatement(
      call("GET", `/api/slips/${orphan.id}/statement`, cookie),
      routeParams(orphan.id)
    );
    expect(statement.status).toBe(403);

    const ack = await acknowledgeScrap(
      call("POST", `/api/slips/${orphan.id}/acknowledge-scrap`, cookie, {}),
      routeParams(orphan.id)
    );
    expect(ack.status).toBe(403);

    const after = await db.slip.findUniqueOrThrow({ where: { id: orphan.id } });
    expect(after.customerName).toBe(before.customerName);
    expect(after.jewellerId).toBeNull();
  });

  it("keeps each shop's message log to that shop", async () => {
    const forSriLakshmi = await db.notificationLog.create({
      data: {
        channel: "DEMO_SMS",
        recipient: "jeweller",
        actor: `jeweller:${seeded.sriLakshmiId}`,
        text: "Tola OTP 246801 for login (valid 5 min). Do not share.",
        isDemo: true,
      },
    });
    const forMumbaiGold = await db.notificationLog.create({
      data: {
        channel: "DEMO_SMS",
        recipient: "jeweller",
        actor: `jeweller:${seeded.mumbaiGoldId}`,
        text: "Tola OTP 135790 for login (valid 5 min). Do not share.",
        isDemo: true,
      },
    });

    const mumbai = await stateFor(asJeweller(seeded.mumbaiGoldId));
    const mumbaiIds = mumbai.notifications.map((n) => n.id);
    expect(mumbaiIds).toContain(forMumbaiGold.id);
    expect(mumbaiIds).not.toContain(forSriLakshmi.id);
    for (const row of mumbai.notifications) {
      expect(row.actor).toBe(`jeweller:${seeded.mumbaiGoldId}`);
    }

    const sriLakshmi = await stateFor(asJeweller(seeded.sriLakshmiId));
    const sriIds = sriLakshmi.notifications.map((n) => n.id);
    expect(sriIds).toContain(forSriLakshmi.id);
    expect(sriIds).not.toContain(forMumbaiGold.id);
  });

  it("shows a jeweller only the karigars linked to their shop", async () => {
    const sriOnly = await db.karigar.create({
      data: {
        name: "Sri Only Karigar",
        phone: "+91 95555 11111",
        speciality: "Ring sizing",
        city: "Pune",
      },
    });
    await db.karigarLink.create({
      data: { jewellerId: seeded.sriLakshmiId, karigarId: sriOnly.id },
    });

    const mumbai = await stateFor(asJeweller(seeded.mumbaiGoldId));
    const mumbaiIds = mumbai.karigars.map((k) => k.id);
    // The global roster leak: a karigar linked to Sri Lakshmi only must not
    // appear on Mumbai Gold's roster.
    expect(mumbaiIds).not.toContain(sriOnly.id);
    // Meena does hold Mumbai Gold's slip #215, so she belongs on that roster.
    expect(mumbaiIds).toContain(seeded.meenaId);

    const sri = await stateFor(asJeweller(seeded.sriLakshmiId));
    expect(sri.karigars.map((k) => k.id)).toContain(sriOnly.id);
  });

  it("links an existing karigar to a second shop instead of duplicating", async () => {
    const before = await db.karigar.count();
    const input = {
      name: "Shared Karigar",
      phone: "+91 95555 22222",
      speciality: "Bangles",
      city: "Mysuru",
    };

    const first = await addKarigarRoute(
      call("POST", "/api/karigars", asJeweller(seeded.sriLakshmiId), input)
    );
    expect(first.status).toBe(200);
    const created = (await first.json()) as { karigar: { id: string } };
    expect(await db.karigar.count()).toBe(before + 1);

    // Same phone from another shop: link the person, do not create a twin.
    const second = await addKarigarRoute(
      call("POST", "/api/karigars", asJeweller(seeded.mumbaiGoldId), input)
    );
    expect(second.status).toBe(200);
    const linked = (await second.json()) as { karigar: { id: string } };
    expect(linked.karigar.id).toBe(created.karigar.id);
    expect(await db.karigar.count()).toBe(before + 1);

    const again = await addKarigarRoute(
      call("POST", "/api/karigars", asJeweller(seeded.mumbaiGoldId), input)
    );
    expect(again.status).toBe(409);
  });
});

// P10-07 (N8): the demo blast radius. The demo PIN is printed on the login card,
// so knowing it must not be enough to wipe a database: every destructive demo
// route needs the deployment flag, a typed "RESET" in the body, and a jeweller
// session — and it may only rebuild the caller's own shop.
describe("P10-07 demo reset gating", () => {
  const resetJar = { cookie: "" };

  async function seedRoute(cookie: string, body?: Record<string, unknown>) {
    return runSeed(call("POST", "/api/seed", cookie, body));
  }

  beforeAll(async () => {
    resetJar.cookie = asJeweller(seeded.sriLakshmiId);
  });

  beforeEach(async () => {
    // The limiter is per shop per hour; start every case from a clean slate.
    await db.loginAttempt.deleteMany({ where: { ip: { startsWith: "reset:" } } });
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    vi.stubEnv("DEMO_RESET_ENABLED", "0");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("refuses a reset when the demo is on but DEMO_RESET_ENABLED is not", async () => {
    const before = await db.slip.count();

    const res = await seedRoute(resetJar.cookie, { confirm: "RESET" });
    expect(res.status).toBe(403);
    expect((await res.json()) as { error?: string }).toMatchObject({
      error: "Demo reset disabled",
    });
    expect(await db.slip.count()).toBe(before);
  });

  it("refuses a reset with both flags on but no typed confirmation (400)", async () => {
    vi.stubEnv("DEMO_RESET_ENABLED", "1");
    const before = await db.slip.count();

    const res = await seedRoute(resetJar.cookie, {});
    expect(res.status).toBe(400);
    expect((await res.json()) as { error?: string }).toMatchObject({
      error: "Type RESET to confirm",
    });
    expect(await db.slip.count()).toBe(before);
  });

  it("resets only the caller's shop when both flags and RESET are present", async () => {
    vi.stubEnv("DEMO_RESET_ENABLED", "1");

    const mumbaiSlip = await db.slip.findUniqueOrThrow({ where: { id: seeded.mumbaiGoldSlipId } });
    const mumbaiBefore = await db.slip.count({ where: { jewellerId: seeded.mumbaiGoldId } });
    const sriBefore = await db.slip.findMany({
      where: { jewellerId: seeded.sriLakshmiId },
      select: { id: true },
    });
    expect(sriBefore.length).toBeGreaterThan(0);

    const res = await seedRoute(resetJar.cookie, { confirm: "RESET" });
    expect(res.status).toBe(200);
    expect((await res.json()) as { ok?: boolean }).toMatchObject({ ok: true });

    // The other shop is untouched: same row, same count.
    const mumbaiAfter = await db.slip.findUniqueOrThrow({ where: { id: seeded.mumbaiGoldSlipId } });
    expect(mumbaiAfter.number).toBe(mumbaiSlip.number);
    expect(await db.slip.count({ where: { jewellerId: seeded.mumbaiGoldId } })).toBe(mumbaiBefore);

    // The caller's shop was rebuilt: fresh rows, same demo numbers.
    const sriAfter = await db.slip.findMany({
      where: { jewellerId: seeded.sriLakshmiId },
      select: { id: true, number: true },
    });
    const oldIds = new Set(sriBefore.map((s) => s.id));
    expect(sriAfter.some((s) => oldIds.has(s.id))).toBe(false);
    expect(sriAfter.map((s) => s.number).sort((a, b) => a - b)).toEqual([211, 212, 213, 214]);

    // And the chain still verifies after the gap was closed: the remaining
    // entries are renumbered from 1 and re-hashed from GENESIS.
    const entries = await db.ledgerEntry.findMany({ orderBy: { seq: "asc" } });
    expect(entries.map((e) => e.seq)).toEqual(entries.map((_, i) => i + 1));
    expect(verifyLedgerChain(entries).ok).toBe(true);
  });

  it("gates demo-tamper and the scale seed the same way", async () => {
    // Flags on but reset disabled: both refuse before they touch anything.
    const tamperClosed = await demoTamper(
      call("POST", "/api/ledger/demo-tamper", resetJar.cookie, { confirm: "RESET", action: "repair" })
    );
    expect(tamperClosed.status).toBe(403);
    expect((await tamperClosed.json()) as { error?: string }).toMatchObject({
      error: "Demo reset disabled",
    });

    const scaleClosed = await runSeedScale(
      call("POST", "/api/seed/scale", resetJar.cookie, { confirm: "RESET" })
    );
    expect(scaleClosed.status).toBe(403);

    // Open both: the scale seed grows the caller's shop only.
    vi.stubEnv("DEMO_RESET_ENABLED", "1");
    const mumbaiBefore = await db.slip.count({ where: { jewellerId: seeded.mumbaiGoldId } });
    const sriBefore = await db.slip.count({ where: { jewellerId: seeded.sriLakshmiId } });

    const scale = await runSeedScale(
      call("POST", "/api/seed/scale", resetJar.cookie, { confirm: "RESET" })
    );
    expect(scale.status).toBe(200);
    const scaleBody = (await scale.json()) as { ok: boolean; slips: number; karigars: number };
    expect(scaleBody.ok).toBe(true);
    expect(scaleBody.slips).toBe(40);
    expect(await db.slip.count({ where: { jewellerId: seeded.sriLakshmiId } })).toBe(sriBefore + 40);
    expect(await db.slip.count({ where: { jewellerId: seeded.mumbaiGoldId } })).toBe(mumbaiBefore);

    // demo-tamper needs the same confirmation: no RESET, no tamper.
    const tamperOpen = await demoTamper(
      call("POST", "/api/ledger/demo-tamper", resetJar.cookie, { action: "repair" })
    );
    expect(tamperOpen.status).toBe(400);
  });
});
