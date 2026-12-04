// P10-08a: the global daily spend guard for the AI providers.
//
// A runaway loop or a busy demo day could otherwise ring up an unbounded bill.
// The count comes from AgentRun rows written for the paid providers today; the
// cap itself is `AI_DAILY_CAP` (default 200). Over the cap, the agent seams
// return their fallback and every caller keeps its deterministic answer.
import { db } from "@/lib/db";

export const DEFAULT_AI_DAILY_CAP = 200;

/** The configured cap, or the default when unset/blank/unusable. */
export function aiDailyCap(): number {
  const raw = Number(process.env.AI_DAILY_CAP);
  if (!Number.isFinite(raw) || raw <= 0) return DEFAULT_AI_DAILY_CAP;
  return Math.floor(raw);
}

/** Midnight this morning, in the server's own timezone. */
export function startOfToday(): Date {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d;
}

export async function checkDailyCap(): Promise<{ allowed: boolean; used: number; cap: number }> {
  const cap = aiDailyCap();
  try {
    const used = await db.agentRun.count({
      where: {
        provider: { in: ["lyzr", "openai"] },
        createdAt: { gte: startOfToday() },
      },
    });
    return { allowed: used < cap, used, cap };
  } catch {
    // A trace table that cannot be read must not take the agents down with it;
    // the per-call timeouts still bound the damage.
    return { allowed: true, used: 0, cap };
  }
}
