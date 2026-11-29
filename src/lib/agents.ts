// P6-03: guardrail for the fair-wastage explainer.
//
// This is the one file in src/ allowed to name the words we forbid: a blocklist
// has to contain what it blocks. UI copy and every other module stay clean, and
// the copy-lint test asserts precisely that.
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
