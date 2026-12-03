import crypto from "crypto";
import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireJeweller } from "@/lib/auth";
import { defaultNotifier, runWatcher, type Notifier } from "@/lib/notify";
import { logAgentRun } from "@/lib/agent-log";
import { watcherAlerts } from "@/lib/tola";
import { applyWatcherDrafts, draftWatcherAlerts } from "@/lib/agents";

// P10-06b: timingSafeEqual is Node crypto, and the daily cron runs here.
export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type ShopRun = {
  generated: number;
  sent: number;
  skipped: number;
  failed: number;
  drafted: number;
};

/**
 * A client view whose slip reads are limited to one shop. The Watcher library
 * reads every slip it is given, so the shop scope has to be applied here —
 * otherwise a manual run would message every jeweller's karigars (P10-02).
 */
function shopScope(jewellerId: string): typeof db {
  return db.$extends({
    query: {
      slip: {
        async findMany({ args, query }) {
          args.where = { ...(args.where ?? {}), jewellerId };
          return query(args);
        },
      },
    },
  }) as unknown as typeof db;
}

/**
 * Run the Watcher for one shop: draft the wording, send what is not already
 * logged for today, and record one trace row. The unique AlertLog key
 * (slip + level + day) keeps re-runs quiet.
 */
async function runForShop(
  jewellerId: string,
  origin: string,
  method: "GET" | "POST"
): Promise<ShopRun> {
  const client = shopScope(jewellerId);

  const slips = await client.slip.findMany({
    include: { karigar: true },
    orderBy: { dueDate: "asc" },
  });
  const drafts = await draftWatcherAlerts(
    watcherAlerts(
      slips.map((s) => ({
        number: s.number,
        job: s.job,
        isWedding: s.isWedding,
        dueDate: s.dueDate,
        status: s.status,
        karigarName: s.karigar.name,
      }))
    )
  );

  // Keep whatever the send loop appended (the wedding status link).
  const inner = defaultNotifier(client);
  const notifier: Notifier = {
    name: `${inner.name}:watcher-llm`,
    send: (input) => inner.send({ ...input, text: applyWatcherDrafts(input.text, drafts) }),
  };

  const result = await runWatcher(client, notifier, undefined, origin);

  await logAgentRun(
    "Watcher",
    `run:${method}`,
    `${result.entries.length} reminders`,
    "rule",
    0,
    false,
    jewellerId
  );

  return {
    generated: result.generated,
    sent: result.sent,
    skipped: result.skipped,
    failed: result.failed,
    drafted: drafts.filter((d) => d.source === "llm").length,
  };
}

/** Constant-time bearer check that never logs or echoes the secret. */
function isCronRequest(req: Request): boolean {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;

  const header = req.headers.get("authorization") ?? "";
  if (!header.startsWith("Bearer ")) return false;

  const given = Buffer.from(header.slice("Bearer ".length), "utf8");
  const expected = Buffer.from(secret, "utf8");
  // timingSafeEqual throws on length mismatch, so compare lengths first.
  if (given.length !== expected.length) return false;
  return crypto.timingSafeEqual(given, expected);
}

// Daily system cron (see vercel.json): every shop, one run each.
export async function GET(req: Request) {
  if (!isCronRequest(req)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const origin = new URL(req.url).origin;
  const jewellers = await db.jeweller.findMany({
    select: { id: true, name: true },
    orderBy: { name: "asc" },
  });

  const runs: Array<ShopRun & { jewellerId: string; name: string }> = [];
  for (const jeweller of jewellers) {
    const run = await runForShop(jeweller.id, origin, "GET");
    runs.push({ jewellerId: jeweller.id, name: jeweller.name, ...run });
  }

  return NextResponse.json({
    ok: true,
    ran: runs.length,
    sent: runs.reduce((total, run) => total + run.sent, 0),
    jewellers: runs,
  });
}

// Manual run from the jeweller's dashboard — only that shop's slips.
export async function POST(req: Request) {
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;
  if (!actor.jewellerId) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const result = await runForShop(actor.jewellerId, new URL(req.url).origin, "POST");
  return NextResponse.json({
    ok: true,
    summary:
      result.generated === 0
        ? "All quiet — nothing needs a reminder today."
        : `${result.sent} reminder${result.sent === 1 ? "" : "s"} sent, ${result.skipped} already logged today.`,
    ...result,
  });
}
