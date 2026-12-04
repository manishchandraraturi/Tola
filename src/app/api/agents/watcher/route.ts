import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { watcherAlerts } from "@/lib/tola";
import { requireJeweller } from "@/lib/auth";
import { logAgentRun } from "@/lib/agent-log";
import {
  draftWatcherAlerts,
  isAccusatory,
  watcherPrompt,
  type WatcherDraft,
} from "@/lib/agents";
import { callLyzrJson } from "@/lib/llm";
import { cacheKey } from "@/lib/ai-cache";

export const dynamic = "force-dynamic";

const LyzrWatcherSchema = z.object({ message: z.string() });

/** The alert plus the path that wrote its sentence. */
type RouteDraft = Omit<WatcherDraft, "source"> & { source: "lyzr" | "llm" | "rule" };

// Watcher: tracks every due date, puts wedding orders first, warns early.
// P6-04: the ranking and the numbers stay deterministic — only the wording is
// drafted, and each alert says which path wrote it.
//
// P10-08b: the wording now falls Lyzr → LLM → rule. The Watcher's own agent is
// tried first (its id lives in LYZR_AGENT_ID_WATCHER); whatever it writes still
// has to pass the accusatory guardrail, and alerts it cannot answer drop into
// draftWatcherAlerts for the LLM-then-template chain.
export async function GET(req: NextRequest) {
  // P10-02 (N1): only a jeweller runs the Watcher, and only over their own
  // shop's slips. A karigar session gets 403 instead of the whole workshop.
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;
  const slips = await db.slip.findMany({
    where: { jewellerId: actor.jewellerId },
    include: { karigar: true },
    orderBy: { dueDate: "asc" },
  });
  const draftingStartedAt = Date.now();
  const ruleAlerts = watcherAlerts(
    slips.map((s) => ({
      number: s.number,
      job: s.job,
      isWedding: s.isWedding,
      dueDate: s.dueDate,
      status: s.status,
      karigarName: s.karigar.name,
    }))
  );

  let alerts: RouteDraft[];
  if (process.env.LYZR_API_KEY && process.env.LYZR_AGENT_ID_WATCHER) {
    const lyzrMessages = await Promise.all(
      ruleAlerts.map(async (alert) => {
        const prompt = watcherPrompt({
          level: alert.level,
          daysUntilDue: alert.daysLeft,
          job: alert.job,
          isWedding: alert.level === "wedding-soon",
        });
        const lyzr = await callLyzrJson(
          prompt,
          LyzrWatcherSchema,
          5000,
          cacheKey(actor.jewellerId ?? "", prompt),
          "LYZR_AGENT_ID_WATCHER"
        );
        const message = lyzr.data?.message.trim();
        if (lyzr.fallback || !message || isAccusatory(message)) return null;
        return message;
      })
    );

    // Only the alerts Lyzr could not answer go to the LLM; the rest keep the
    // model out of the loop entirely.
    const pending = ruleAlerts.filter((_, i) => !lyzrMessages[i]);
    const fallbacks = await draftWatcherAlerts(pending);
    let cursor = 0;
    alerts = ruleAlerts.map((alert, i) => {
      const message = lyzrMessages[i];
      if (message) {
        return { ...alert, ruleMessage: alert.message, message, source: "lyzr" as const };
      }
      return fallbacks[cursor++];
    });
  } else {
    alerts = await draftWatcherAlerts(ruleAlerts);
  }

  const byLyzr = alerts.filter((a) => a.source === "lyzr").length;
  const byLlm = alerts.filter((a) => a.source === "llm").length;
  const drafted = byLyzr + byLlm;
  // P10-04 (N9): label the path that actually answered, not a fixed string.
  const provider: "lyzr" | "openai" | "rule" = byLyzr > 0 ? "lyzr" : byLlm > 0 ? "openai" : "rule";
  await logAgentRun(
    "Watcher",
    `${alerts.length} due alert(s)`,
    `${drafted} drafted (${byLyzr} Lyzr, ${byLlm} model), ${alerts.length - drafted} on the template`,
    provider,
    Date.now() - draftingStartedAt,
    alerts.length > 0 && drafted === 0,
    actor.jewellerId
  );

  return NextResponse.json({
    alerts,
    summary: alerts.length
      ? `${alerts.length} thing${alerts.length === 1 ? "" : "s"} need attention. Wedding orders come first.`
      : "All quiet. Nothing due this week.",
  });
}
