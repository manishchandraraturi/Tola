import { NextRequest, NextResponse } from "next/server";
import { db } from "@/lib/db";
import { watcherAlerts } from "@/lib/tola";
import { requireSession } from "@/lib/auth";
import { logAgentRun } from "@/lib/agent-log";
import { draftWatcherAlerts } from "@/lib/agents";

export const dynamic = "force-dynamic";

// Watcher: tracks every due date, puts wedding orders first, warns early.
// P6-04: the ranking and the numbers stay deterministic — only the wording is
// drafted, and each alert says whether it came from the model or the template.
export async function GET(req: NextRequest) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  const slips = await db.slip.findMany({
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
  await logAgentRun(
    "Watcher",
    `${alerts.length} due alert(s)`,
    `${drafted} drafted by the model, ${alerts.length - drafted} on the template`,
    drafted ? "openai" : "rule",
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
