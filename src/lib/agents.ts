// P6-03: guardrail for the fair-wastage explainer.
//
// This is the one file in src/ allowed to name the words we forbid: a blocklist
// has to contain what it blocks. UI copy and every other module stay clean, and
// the copy-lint test asserts precisely that.
import { z } from "zod";
import { callLlm } from "@/lib/llm";
import type { WatcherAlert } from "@/lib/tola";

export const ACCUSATORY_WORDS = [
  "theft",
  "thief",
  "stole",
  "steal",
  "cheat",
  "fraud",
  "suspicious",
  "scam",
] as const;

/** True when a model-written sentence uses language we never send to a client. */
export function isAccusatory(text: string): boolean {
  const lower = String(text ?? "").toLowerCase();
  return ACCUSATORY_WORDS.some((word) => lower.includes(word));
}

/** The explainer prompt. Evidence only — never the karigar's name. */
export function fairWastagePrompt(evidence: string): string {
  return `Rewrite this wastage verdict into a neutral, non-accusatory explanation in 2 sentences. Do not use words like theft, steal, cheat, fraud, or suspicious. Evidence: ${evidence}`;
}

// ---- P6-04: the Watcher's reminder wording -----------------------------------
//
// The ranking, the day key and the AlertLog de-duplication stay deterministic.
// Only the sentence a karigar reads is drafted here, and only when the model
// returns something we are willing to send.

export type WatcherPromptInput = {
  level: string;
  daysUntilDue: number;
  job: string;
  isWedding: boolean;
};

/** Days as plain words the model may repeat, never a date it has to compute. */
export function watcherDuePhrase(daysUntilDue: number): string {
  const n = Math.abs(daysUntilDue);
  if (daysUntilDue < 0) return `${n} day${n === 1 ? "" : "s"} past its due date`;
  if (daysUntilDue === 0) return "due today";
  return `due in ${n} day${n === 1 ? "" : "s"}`;
}

export function watcherPrompt(alert: WatcherPromptInput): string {
  return [
    `Write one short, friendly WhatsApp reminder (at most 2 sentences, English) from a jeweller to the karigar about this job.`,
    `Job: ${alert.job}.`,
    `Urgency: ${alert.level}${alert.isWedding ? " (wedding order — the highest priority)" : ""}.`,
    `The job is exactly ${watcherDuePhrase(alert.daysUntilDue)}.`,
    `State only these facts: do not invent or change any date, and do not add amounts, names or numbers that are not given here.`,
    `Stay neutral and non-accusatory.`,
    `Return JSON: {"message": string}.`,
  ].join(" ");
}

const WatcherMessageSchema = z.object({ message: z.string() });

export type WatcherDraft = WatcherAlert & {
  /** The deterministic sentence this draft replaces, kept for the send loop. */
  ruleMessage: string;
  source: "llm" | "rule";
};

/**
 * One draft per alert, same order as the alerts handed in — so the caller's
 * ranking is preserved exactly. Falls back to the deterministic sentence when
 * the model is unavailable, empty, or accusatory.
 */
export async function draftWatcherAlerts(
  alerts: WatcherAlert[],
  timeoutMs = 4000
): Promise<WatcherDraft[]> {
  return Promise.all(
    alerts.map(async (alert) => {
      const rule: WatcherDraft = {
        ...alert,
        ruleMessage: alert.message,
        source: "rule",
      };
      const llm = await callLlm(
        watcherPrompt({
          level: alert.level,
          daysUntilDue: alert.daysLeft,
          job: alert.job,
          isWedding: alert.level === "wedding-soon",
        }),
        WatcherMessageSchema,
        timeoutMs
      );
      if (llm.fallback || !llm.data) return rule;
      const message = llm.data.message.trim();
      if (!message || isAccusatory(message)) return rule;
      return { ...rule, message, source: "llm" };
    })
  );
}

/**
 * Swap a drafted sentence in for its deterministic original, keeping whatever
 * the send loop appended (the wedding status link). Texts without a draft are
 * returned untouched.
 */
export function applyWatcherDrafts(text: string, drafts: WatcherDraft[]): string {
  for (const d of drafts) {
    if (d.source !== "llm" || !d.ruleMessage) continue;
    if (text === d.ruleMessage) return d.message;
    if (text.startsWith(d.ruleMessage)) {
      return `${d.message}${text.slice(d.ruleMessage.length)}`;
    }
  }
  return text;
}
