// P7 tests: notifier fallback, Watcher de-duplication/ranking, and the
// karigar-scoped WhatsApp chat commands. Throwaway SQLite DB per run.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import type { WatcherAlert } from "@/lib/tola";
import {
  DemoNotifier,
  WhatsAppNotifier,
  rankWatcherAlerts,
  runWatcher,
} from "@/lib/notify";
import { handleWhatsappChat, parseChatCommand } from "@/lib/whatsapp";
import {
  applyWatcherDrafts,
  draftWatcherAlerts,
  watcherDuePhrase,
  watcherPrompt,
} from "@/lib/agents";
import { callLlm } from "@/lib/llm";
import { watcherAlerts } from "@/lib/tola";

// P6-04: the Watcher route drafts wording through the LLM. Mock the model and
// the session; the db module is the file's own throwaway SQLite client so the
// routes under test (P10-06b included) run against real rows.
const hoisted = vi.hoisted(() => {
  const tmp = (process.env.TEMP ?? process.env.TMP ?? "/tmp").replace(/\\/g, "/");
  return { url: `file:${tmp}/tola-notify-${process.pid}-${Date.now()}.db` };
});

type TestActor = {
  role: "jeweller" | "karigar";
  actorString: string;
  jewellerId?: string;
  karigarId?: string;
  name: string;
};

const DEFAULT_ACTOR: TestActor = {
  role: "jeweller",
  actorString: "jeweller:test-jeweller",
  jewellerId: "test-jeweller",
  name: "Test Shop",
};

// The manual-run test needs a different shop, so the session is switchable.
const authState = vi.hoisted(() => ({
  actor: {
    role: "jeweller",
    actorString: "jeweller:test-jeweller",
    jewellerId: "test-jeweller",
    name: "Test Shop",
  } as TestActor,
}));

vi.mock("@/lib/auth", () => ({
  requireSession: async () => authState.actor,
  requireJeweller: async () => authState.actor,
}));
vi.mock("@/lib/llm", () => ({ callLlm: vi.fn() }));
vi.mock("@/lib/db", async () => {
  const { PrismaClient } = await import("@prisma/client");
  const db = new PrismaClient({ datasources: { db: { url: hoisted.url } } });
  return { db, initDb: async () => {} };
});

import { db } from "@/lib/db";
import { GET as watcherRoute } from "@/app/api/agents/watcher/route";
import { GET as cronRun, POST as manualRun } from "@/app/api/agents/watcher/run/route";
import { GET as health } from "@/app/api/health/route";

const client: PrismaClient = db;
let nextNumber = 700;

beforeAll(async () => {
  execFileSync(
    process.execPath,
    ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
    { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: hoisted.url }, stdio: "pipe" }
  );
}, 120_000);

beforeEach(async () => {
  authState.actor = { ...DEFAULT_ACTOR };
  await client.alertLog.deleteMany({});
  await client.otpChallenge.deleteMany({});
  await client.notificationLog.deleteMany({});
  await client.payment.deleteMany({});
  await client.ledgerEntry.deleteMany({});
  await client.slip.deleteMany({});
  await client.karigarLink.deleteMany({});
  await client.agentRun.deleteMany({});
  await client.jeweller.deleteMany({});
  await client.karigar.deleteMany({});
});

afterAll(async () => {
  await client?.$disconnect();
  const file = hoisted.url.replace(/^file:/, "");
  for (const suffix of ["", "-wal", "-shm"]) {
    const target = `${file}${suffix}`;
    if (fs.existsSync(target)) fs.rmSync(target, { force: true });
  }
});

async function makeKarigar(name = "Ravi Kumar", phone = "+91 98450 11223") {
  return client.karigar.create({
    data: { name, phone, speciality: "Necklace sets", city: "Bengaluru" },
  });
}

async function makeShop(name: string) {
  return client.jeweller.create({ data: { name, pinHash: "hash", pinSalt: "salt" } });
}

type SlipOverrides = {
  status?: string;
  weightGrams?: number;
  isWedding?: boolean;
  job?: string;
  dueDate?: Date;
  jewellerId?: string;
};

async function makeSlip(karigarId: string, overrides: SlipOverrides = {}) {
  nextNumber += 1;
  return client.slip.create({
    data: {
      number: nextNumber,
      karigarId,
      weightGrams: 10,
      purity: "22K",
      job: "Necklace set",
      dueDate: new Date(Date.now() + 2 * 86400000),
      wastageAgreedPct: 3,
      ...overrides,
    },
  });
}

// ---- Notifier ---------------------------------------------------------------

describe("Notifier", () => {
  it("DemoNotifier writes to NotificationLog and marks it demo", async () => {
    const notifier = new DemoNotifier(client);
    const result = await notifier.send({
      recipient: "+91 98450 11223",
      actor: "karigar:abc",
      text: "Slip #211 is due tomorrow.",
      channel: "WHATSAPP",
    });
    expect(result.ok).toBe(true);
    expect(result.demo).toBe(true);
    const row = await client.notificationLog.findFirst({});
    expect(row!.channel).toBe("DEMO_SMS");
    expect(row!.isDemo).toBe(true);
    expect(row!.text).toContain("due tomorrow");
  });

  it("WhatsAppNotifier falls back to the demo log when unconfigured", async () => {
    const notifier = new WhatsAppNotifier({
      client,
      token: "",
      phoneId: "",
      fallback: new DemoNotifier(client),
    });
    const result = await notifier.send({
      recipient: "+91 98450 11223",
      actor: "karigar:abc",
      text: "Reminder",
      channel: "WHATSAPP",
    });
    expect(result.ok).toBe(true);
    expect(result.channel).toBe("DEMO_SMS");
    expect(result.demo).toBe(true);
    expect(await client.notificationLog.count()).toBe(1);
  });

  it("WhatsAppNotifier calls the Cloud API when configured", async () => {
    let called: { url: string; body: { to: string } } | null = null;
    const fakeFetch = (async (url: string, init: RequestInit) => {
      called = { url, body: JSON.parse(String(init.body)) };
      return new Response(JSON.stringify({ messages: [{ id: "wamid.TEST" }] }), { status: 200 });
    }) as unknown as typeof fetch;

    const notifier = new WhatsAppNotifier({
      client,
      token: "test-token",
      phoneId: "123456",
      fetchImpl: fakeFetch,
    });
    const result = await notifier.send({
      recipient: "+91 98450 11223",
      actor: "karigar:abc",
      text: "Slip #211 is due tomorrow.",
      channel: "WHATSAPP",
    });

    expect(result.ok).toBe(true);
    expect(result.channel).toBe("WHATSAPP");
    expect(result.demo).toBe(false);
    expect(called!.url).toContain("/123456/messages");
    expect(called!.body.to).toBe("919845011223");

    const row = await client.notificationLog.findFirst({});
    expect(row!.channel).toBe("WHATSAPP");
    expect(row!.isDemo).toBe(false);
  });

  it("WhatsAppNotifier falls back when the Cloud API fails", async () => {
    const failingFetch = (async () =>
      new Response("nope", { status: 500 })) as unknown as typeof fetch;
    const notifier = new WhatsAppNotifier({
      client,
      token: "test-token",
      phoneId: "123456",
      fallback: new DemoNotifier(client),
      fetchImpl: failingFetch,
    });
    const result = await notifier.send({
      recipient: "+91 98450 11223",
      actor: "karigar:abc",
      text: "Reminder",
    });
    expect(result.ok).toBe(true);
    expect(result.channel).toBe("DEMO_SMS");
    expect(result.error).toContain("500");
    expect(await client.notificationLog.count()).toBe(1);
  });
});

// ---- Watcher ----------------------------------------------------------------

function alert(level: WatcherAlert["level"], slipNumber: number): WatcherAlert {
  return {
    slipNumber,
    job: "Job",
    karigarName: "Ravi Kumar",
    dueDate: new Date().toISOString(),
    daysLeft: 1,
    level,
    message: `#${slipNumber}`,
  };
}

describe("Watcher", () => {
  it("ranks wedding orders first, then overdue, urgent and info", () => {
    const out = rankWatcherAlerts([
      alert("info", 1),
      alert("urgent", 2),
      alert("overdue", 3),
      alert("wedding-soon", 4),
    ]);
    expect(out.map((a) => a.level)).toEqual(["wedding-soon", "overdue", "urgent", "info"]);
  });

  it("sends once per slip, level and day — a re-run is skipped", async () => {
    const k = await makeKarigar();
    await makeSlip(k.id, { isWedding: true });
    const notifier = new DemoNotifier(client);
    const now = new Date();

    const first = await runWatcher(client, notifier, now);
    expect(first.generated).toBe(1);
    expect(first.sent).toBe(1);
    expect(first.skipped).toBe(0);

    const second = await runWatcher(client, notifier, now);
    expect(second.sent).toBe(0);
    expect(second.skipped).toBe(1);

    expect(await client.alertLog.count()).toBe(1);
    expect(await client.notificationLog.count()).toBe(1);
  });

  it("sends again the next day", async () => {
    const k = await makeKarigar();
    await makeSlip(k.id, { isWedding: true });
    const notifier = new DemoNotifier(client);
    const now = new Date();

    await runWatcher(client, notifier, now);
    const tomorrow = await runWatcher(client, notifier, new Date(now.getTime() + 86400000));

    expect(tomorrow.sent).toBe(1);
    expect(await client.alertLog.count()).toBe(2);
    expect(await client.notificationLog.count()).toBe(2);
  });
});

// ---- WhatsApp chat ----------------------------------------------------------

describe("WhatsApp chat", () => {
  it("parses commands in plain language", () => {
    expect(parseChatCommand("balance").kind).toBe("balance");
    expect(parseChatCommand("Status #211")).toEqual({ kind: "status", slipNumber: 211 });
    expect(parseChatCommand("OK 212")).toEqual({ kind: "ok", slipNumber: 212 });
    expect(parseChatCommand("hello there")).toEqual({ kind: "help", reason: "unknown" });
    expect(parseChatCommand("   ")).toEqual({ kind: "help", reason: "empty" });
  });

  it("answers balance from this karigar's own gold only", async () => {
    const k1 = await makeKarigar();
    const k2 = await makeKarigar("Suresh Patel", "+91 99001 44557");
    await makeSlip(k1.id, { status: "WORKING", weightGrams: 10 });
    await makeSlip(k1.id, { status: "ISSUED", weightGrams: 5 });
    await makeSlip(k1.id, { status: "RETURNED", weightGrams: 2 });
    await makeSlip(k2.id, { status: "WORKING", weightGrams: 8 });

    const reply = await handleWhatsappChat(client, { karigarId: k1.id, text: "balance" });
    expect(reply.ok).toBe(true);
    expect(reply.reply).toContain("15.00 g");
    expect(reply.reply).not.toContain("23.00 g");
  });

  it("returns status and due date for an owned slip", async () => {
    const k = await makeKarigar();
    const slip = await makeSlip(k.id, { status: "WORKING" });

    const reply = await handleWhatsappChat(client, {
      karigarId: k.id,
      text: `status ${slip.number}`,
    });
    expect(reply.ok).toBe(true);
    expect(reply.reply).toContain(`Slip #${slip.number}`);
    expect(reply.reply).toContain("GOLD WITH KARIGAR");
    expect(reply.reply).toContain("Due");
  });

  it("does not reveal another karigar's slip", async () => {
    const k1 = await makeKarigar();
    const k2 = await makeKarigar("Suresh Patel", "+91 99001 44557");
    const other = await makeSlip(k2.id, { job: "Someone else's bangle", status: "WORKING" });

    const reply = await handleWhatsappChat(client, {
      karigarId: k1.id,
      text: `status ${other.number}`,
    });
    expect(reply.reply).toContain("don't see that slip on your account");
    expect(reply.reply).not.toContain("Someone else's bangle");
  });

  it("'ok <slip>' starts the OTP but never marks the payment paid", async () => {
    const k = await makeKarigar();
    const slip = await makeSlip(k.id, { status: "SETTLED" });
    const payment = await client.payment.create({
      data: { slipId: slip.id, amount: 3800, status: "PENDING", upiRef: "410023456789" },
    });

    const reply = await handleWhatsappChat(client, {
      karigarId: k.id,
      text: `ok ${slip.number}`,
    });

    expect(reply.ok).toBe(true);
    expect(reply.command).toBe("ok");
    expect(reply.challengeId).toBeTruthy();
    expect(reply.demoCode).toMatch(/^\d{6}$/);
    expect(reply.reply).toContain("OTP sent");

    const after = await client.payment.findUnique({ where: { id: payment.id } });
    expect(after!.status).toBe("PENDING");
    expect(after!.paidConfirmedAt).toBeNull();
    expect(await client.otpChallenge.count()).toBe(1);
  });

  it("'ok <slip>' explains when the slip is not at settlement yet", async () => {
    const k = await makeKarigar();
    const slip = await makeSlip(k.id, { status: "RETURNED" });

    const reply = await handleWhatsappChat(client, {
      karigarId: k.id,
      text: `ok ${slip.number}`,
    });
    expect(reply.ok).toBe(true);
    expect(reply.challengeId).toBeUndefined();
    expect(reply.reply).toContain("isn't at settlement yet");
  });

  it("'ok <slip>' waits for the jeweller's UPI reference", async () => {
    const k = await makeKarigar();
    const slip = await makeSlip(k.id, { status: "SETTLED" });
    await client.payment.create({
      data: { slipId: slip.id, amount: 3800, status: "PENDING" },
    });

    const reply = await handleWhatsappChat(client, {
      karigarId: k.id,
      text: `ok ${slip.number}`,
    });
    expect(reply.ok).toBe(true);
    expect(reply.challengeId).toBeUndefined();
    expect(reply.reply).toContain("hasn't recorded the UPI reference");
  });
});

// ---- Watcher drafting (P6-04) -----------------------------------------------

describe("Watcher drafting", () => {
  // The route now reads the real throwaway database, so seed the slip these
  // expectations are written against (undoing the fake it used to be given).
  beforeEach(async () => {
    vi.stubEnv("LYZR_API_KEY", "");
    vi.stubEnv("LYZR_AGENT_ID_WATCHER", "");
    // The route is tenant-scoped (P10-02), so the slip belongs to the shop the
    // mocked session stands for.
    const jeweller = await client.jeweller.create({
      data: {
        id: DEFAULT_ACTOR.jewellerId as string,
        name: "Test Shop",
        pinHash: "hash",
        pinSalt: "salt",
      },
    });
    const k = await makeKarigar();
    await client.slip.create({
      data: {
        number: 901,
        jewellerId: jeweller.id,
        karigarId: k.id,
        weightGrams: 10,
        purity: "22K",
        job: "Necklace set",
        isWedding: true,
        status: "WORKING",
        dueDate: new Date(Date.now() + 2 * 86400000),
        wastageAgreedPct: 3,
      },
    });
  });

  type ResponseBody = {
    alerts: Array<{ message: string; source: string; level: string; daysLeft: number; job: string }>;
    summary: string;
  };

  async function readRoute(): Promise<ResponseBody> {
    const res = await watcherRoute(new NextRequest("http://localhost/api/agents/watcher"));
    expect(res.status).toBe(200);
    return (await res.json()) as ResponseBody;
  }

  it("sends the model's message and marks it as llm", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: {
        message:
          "Namaste Ravi, the wedding necklace set is due in 2 days — can you keep it ready?",
      },
      fallback: false,
      latencyMs: 21,
    });

    const body = await readRoute();
    const alert = body.alerts[0];

    expect(alert.message).toContain("Namaste Ravi");
    expect(alert.source).toBe("llm");
    // The decision itself is untouched.
    expect(alert.level).toBe("wedding-soon");
    expect(alert.daysLeft).toBe(2);
    expect(alert.job).toBe("Necklace set");
  });

  it("states the days remaining in the prompt and forbids invented dates", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({ data: null, fallback: true, latencyMs: 0 });
    await readRoute();

    const prompt = String(vi.mocked(callLlm).mock.calls.at(-1)?.[0] ?? "");
    expect(prompt).toContain("due in 2 days");
    expect(prompt).toContain("Necklace set");
    expect(prompt).toContain("wedding order");
    expect(prompt).toMatch(/do not invent or change any date/i);
  });

  it("falls back to the deterministic text when the model is unavailable", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: null,
      fallback: true,
      error: "No API key",
      latencyMs: 0,
    });

    const body = await readRoute();
    const alert = body.alerts[0];

    expect(alert.source).toBe("rule");
    expect(alert.message).toContain("Wedding order!");
    expect(alert.message).toContain("Slip #901");
  });

  it("falls back when the model's message accuses someone", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: { message: "Ravi stole gold last time; hurry with this one." },
      fallback: false,
      latencyMs: 8,
    });

    const body = await readRoute();
    expect(body.alerts[0].source).toBe("rule");
    expect(body.alerts[0].message).toContain("Wedding order!");
    expect(JSON.stringify(body)).not.toMatch(/stole/i);
  });

  it("keeps the drafted order and only rewords, never re-ranks", async () => {
    const rule = watcherAlerts([
      {
        number: 1,
        job: "Ring set",
        isWedding: true,
        dueDate: new Date(Date.now() + 2 * 86400000),
        status: "WORKING",
        karigarName: "Ravi Kumar",
      },
      {
        number: 2,
        job: "Bangle set",
        isWedding: false,
        dueDate: new Date(Date.now() - 3 * 86400000),
        status: "WORKING",
        karigarName: "Ravi Kumar",
      },
    ]);
    vi.mocked(callLlm).mockResolvedValue({
      data: { message: "A friendly nudge about this job." },
      fallback: false,
      latencyMs: 5,
    });

    const drafts = await draftWatcherAlerts(rule);
    expect(drafts.map((d) => d.slipNumber)).toEqual(rule.map((a) => a.slipNumber));
    expect(drafts.every((d) => d.source === "llm")).toBe(true);
    expect(drafts[0].ruleMessage).toBe(rule[0].message);
    expect(drafts[0].level).toBe(rule[0].level);
  });

  it("swaps the sentence into the send-loop text and keeps the status link", () => {
    const alert = watcherAlerts([
      {
        number: 5,
        job: "Necklace set",
        isWedding: true,
        dueDate: new Date(Date.now() + 86400000),
        status: "WORKING",
        karigarName: "Ravi Kumar",
      },
    ])[0];
    const drafts = [
      { ...alert, ruleMessage: alert.message, message: "Gentle reminder: due tomorrow.", source: "llm" as const },
    ];

    expect(applyWatcherDrafts(`${alert.message} Customer status page: https://x/status/t`, drafts)).toBe(
      "Gentle reminder: due tomorrow. Customer status page: https://x/status/t"
    );
    expect(applyWatcherDrafts("something else entirely", drafts)).toBe("something else entirely");
  });

  it("phrases the days remaining without computing a date", () => {
    expect(watcherDuePhrase(-1)).toBe("1 day past its due date");
    expect(watcherDuePhrase(-4)).toBe("4 days past its due date");
    expect(watcherDuePhrase(0)).toBe("due today");
    expect(watcherDuePhrase(1)).toBe("due in 1 day");
    expect(watcherDuePhrase(3)).toBe("due in 3 days");
    expect(watcherPrompt({ level: "overdue", daysUntilDue: -4, job: "Bangle set", isWedding: false })).toContain(
      "4 days past its due date"
    );
  });
});

// ---- Cron, manual run and health (P10-06b) ----------------------------------

describe("Watcher cron and health", () => {
  const SECRET = "test-cron-secret-not-real";

  function cronRequest(authorization?: string) {
    const headers: Record<string, string> = {};
    if (authorization) headers.authorization = authorization;
    return new NextRequest("http://localhost/api/agents/watcher/run", {
      method: "GET",
      headers,
    });
  }

  async function shopWithWeddingSlip(shop: string, karigar: string, phone: string) {
    const jeweller = await makeShop(shop);
    const k = await makeKarigar(karigar, phone);
    const slip = await makeSlip(k.id, { jewellerId: jeweller.id, isWedding: true });
    return { jeweller, karigar: k, slip };
  }

  it("rejects a cron request with no Authorization header", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const res = await cronRun(cronRequest());
    expect(res.status).toBe(401);
  });

  it("rejects a cron request with the wrong bearer", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    const res = await cronRun(cronRequest("Bearer definitely-not-it"));
    expect(res.status).toBe(401);
  });

  it("rejects every cron request when CRON_SECRET is not configured", async () => {
    vi.stubEnv("CRON_SECRET", "");
    const res = await cronRun(cronRequest("Bearer "));
    expect(res.status).toBe(401);
  });

  it("runs every shop with the cron bearer and dedups the second run", async () => {
    vi.stubEnv("CRON_SECRET", SECRET);
    await shopWithWeddingSlip("Shop A", "A Karigar", "+91 90000 11111");
    await shopWithWeddingSlip("Shop B", "B Karigar", "+91 90000 22222");

    const first = await cronRun(cronRequest(`Bearer ${SECRET}`));
    expect(first.status).toBe(200);
    const body = (await first.json()) as {
      ran: number;
      sent: number;
      jewellers: Array<{ jewellerId: string; sent: number }>;
    };
    expect(body.ran).toBe(2);
    expect(body.sent).toBe(2);
    expect(body.jewellers.map((j) => j.sent)).toEqual([1, 1]);

    const sentAfterFirst = await client.notificationLog.count();
    expect(sentAfterFirst).toBe(2);

    // Same day, same AlertLog key: nothing goes out twice.
    const second = await cronRun(cronRequest(`Bearer ${SECRET}`));
    expect(second.status).toBe(200);
    const secondBody = (await second.json()) as { sent: number };
    expect(secondBody.sent).toBe(0);
    expect(await client.notificationLog.count()).toBe(sentAfterFirst);

    // One trace row per shop, labelled with the path that ran it.
    const traces = await client.agentRun.findMany({
      where: { agent: "Watcher", input: "run:GET" },
    });
    expect(traces).toHaveLength(4);
    expect(traces.map((t) => t.provider)).toEqual(["rule", "rule", "rule", "rule"]);
  });

  it("manual POST touches only the calling shop", async () => {
    const a = await shopWithWeddingSlip("Shop A", "A Karigar", "+91 90000 11111");
    const b = await shopWithWeddingSlip("Shop B", "B Karigar", "+91 90000 22222");
    authState.actor = {
      role: "jeweller",
      actorString: `jeweller:${a.jeweller.id}`,
      jewellerId: a.jeweller.id,
      name: a.jeweller.name,
    };

    const res = await manualRun(
      new NextRequest("http://localhost/api/agents/watcher/run", { method: "POST" })
    );
    expect(res.status).toBe(200);

    expect(await client.alertLog.count({ where: { slipId: a.slip.id } })).toBeGreaterThan(0);
    expect(await client.alertLog.count({ where: { slipId: b.slip.id } })).toBe(0);
    expect(await client.notificationLog.count({ where: { recipient: b.karigar.phone } })).toBe(0);

    const trace = await client.agentRun.findFirstOrThrow({
      where: { agent: "Watcher", input: "run:POST" },
    });
    expect(trace.jewellerId).toBe(a.jeweller.id);
  });

  it("answers the health probe with the database up", async () => {
    const res = await health();
    expect(res.status).toBe(200);
    const body = (await res.json()) as { ok: boolean; db: string; time: string };
    expect(body.ok).toBe(true);
    expect(body.db).toBe("up");
    expect(new Date(body.time).toString()).not.toBe("Invalid Date");
  });
});
