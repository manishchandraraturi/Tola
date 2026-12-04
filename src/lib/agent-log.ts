// P6-06: the Agent Trace. One row per LLM attempt, so a judge can see the model
// working instead of taking it on faith. Logging is best-effort: a trace row is
// never allowed to fail the agent that produced it.
import { db } from "@/lib/db";

/** Longest input we keep. A full prompt has no place in a trace table. */
export const MAX_AGENT_INPUT = 200;

/**
 * P10-08a: `cached` means the 24h cache answered and no money was spent;
 * `capped` marks a call refused by AI_DAILY_CAP. The column is a String, so this
 * union is the type-safety, not the storage.
 */
export type AgentProvider = "lyzr" | "openai" | "rule" | "cached" | "capped";

/**
 * Strip anything that looks like a phone number, then truncate. The trace is
 * shown in the dashboard, so it must never carry a karigar's number.
 */
export function redactAgentInput(text: string): string {
  return String(text ?? "")
    .replace(/\+?\d[\d\s-]{7,}\d/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_AGENT_INPUT);
}

export async function logAgentRun(
  agent: string,
  input: string,
  decision: string | null,
  provider: AgentProvider | (string & {}),
  latencyMs: number,
  fallback: boolean,
  /** P9-02: the shop whose session produced the answer; absent for karigars. */
  jewellerId?: string
): Promise<void> {
  try {
    await db.agentRun.create({
      data: {
        jewellerId: jewellerId ?? null,
        agent,
        input: redactAgentInput(input),
        decision: decision ? redactAgentInput(decision) : null,
        provider,
        latencyMs: Number.isFinite(latencyMs) ? Math.max(0, Math.round(latencyMs)) : 0,
        fallback,
      },
    });
  } catch {
    // Offline, mid-migration, or a mocked db: the agent's answer still stands.
  }
}
