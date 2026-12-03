import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { watcherAlerts } from "@/lib/tola";
import { requireJeweller } from "@/lib/auth";
import { logAgentRun } from "@/lib/agent-log";
import { draftWatcherAlerts } from "@/lib/agents";

export const dynamic = "force-dynamic";

// Watcher: tracks every due date, puts wedding orders first, warns early.
// P6-04: the ranking and the numbers stay deterministic — only the wording is
// drafted, and each alert says whether it came from the model or the template.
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
  const alerts = await draftWatcherAlerts(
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
  const drafted = alerts.filter((a) => a.source === "llm").length;
  // P10-04 (N9): label the path that actually answered, not a fixed string.
  // Watcher drafts go through callLlm (OpenAI-compatible); when nothing was
  // drafted, the deterministic rule wrote every alert.
  const provider: "lyzr" | "openai" | "rule" = drafted > 0 ? "openai" : "rule";
  await logAgentRun(
    "Watcher",
    `${alerts.length} due alert(s)`,
    `${drafted} drafted by the model, ${alerts.length - drafted} on the template`,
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
