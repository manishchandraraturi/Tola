import { NextResponse } from "next/server";
import { db } from "@/lib/db";
import { requireJeweller } from "@/lib/auth";
import { defaultNotifier, runWatcher, type Notifier } from "@/lib/notify";
import { watcherAlerts } from "@/lib/tola";
import { applyWatcherDrafts, draftWatcherAlerts } from "@/lib/agents";

export const dynamic = "force-dynamic";

// Run the Watcher now: message only what has not already gone out today.
// The unique AlertLog key (slip + level + day) keeps re-runs quiet.
//
// P6-04: the wording is drafted before the send loop starts, so the notifier
// sends the model's sentence when there is one and the deterministic template
// otherwise. Ranking, the day key and the AlertLog behaviour are untouched —
// runWatcher still decides what is due and whether today's reminder already went.
export async function POST(req: Request) {
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;

  const origin = new URL(req.url).origin;

  const slips = await db.slip.findMany({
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
  const inner = defaultNotifier(db);
  const notifier: Notifier = {
    name: `${inner.name}:watcher-llm`,
    send: (input) => inner.send({ ...input, text: applyWatcherDrafts(input.text, drafts) }),
  };

  const result = await runWatcher(db, notifier, undefined, origin);
  return NextResponse.json({
    ok: true,
    summary:
      result.generated === 0
        ? "All quiet — nothing needs a reminder today."
        : `${result.sent} reminder${result.sent === 1 ? "" : "s"} sent, ${result.skipped} already logged today.`,
    drafted: drafts.filter((d) => d.source === "llm").length,
    ...result,
  });
}
