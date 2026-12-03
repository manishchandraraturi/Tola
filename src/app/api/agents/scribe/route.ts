import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { scribeParse, matchKarigar } from "@/lib/tola";
import { requireSession } from "@/lib/auth";
import { callLlm } from "@/lib/llm";
import { logAgentRun } from "@/lib/agent-log";

export const dynamic = "force-dynamic";

// P6-02: the model reads the sentence first; the regex parser stays as the
// deterministic fallback, so a missing key or a bad reply changes nothing for
// the jeweller — he still gets a draft and fixes it by hand.
const ScribeDraftSchema = z.object({
  weightGrams: z.number().positive(),
  purity: z.string(),
  job: z.string(),
  dueDate: z.string(),
});

function scribePrompt(text: string) {
  return `Extract gold job details from this transcript. Return JSON with weightGrams (number), purity (e.g. 22K), job (string), and dueDate (ISO string). Transcript: ${text}`;
}

/** "22 karat" / "22K" / "೨೨ ಕೆ" → "22K"; anything else keeps the regex value. */
function normalisePurity(value: string): string | undefined {
  const match = /(24|22|18|14)\s*(?:k|kt|karat|carat)?/i.exec(value ?? "");
  return match ? `${match[1]}K` : undefined;
}

// Scribe: speak, or snap the scale, in Kannada or Hindi.
// Karigar matching stays in lib/tola.ts (pure, unit-tested): full name if
// present, otherwise a first-name match, case-insensitive on word boundaries.
export async function POST(req: NextRequest) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  const body = await req.json();
  const text = String(body.text ?? "").trim();
  if (!text) return NextResponse.json({ error: "Say or type something first." }, { status: 400 });

  const regexParsed = scribeParse(text);
  let parsed = regexParsed;
  let source: "llm" | "regex" = "regex";

  const llm = await callLlm(scribePrompt(text), ScribeDraftSchema);
  if (!llm.fallback && llm.data) {
    const dueMs = Date.parse(llm.data.dueDate);
    parsed = {
      ...regexParsed,
      weight: llm.data.weightGrams,
      purity: normalisePurity(llm.data.purity) ?? regexParsed.purity,
      job: llm.data.job.trim() || regexParsed.job,
      // An unparseable date is worse than the regex's silence: keep what we had.
      ...(Number.isFinite(dueMs) ? { due: new Date(dueMs).toISOString() } : {}),
    };
    source = "llm";
  }

  await logAgentRun(
    "Scribe",
    text,
    `${source}${parsed.weight ? ` · ${parsed.weight} g` : ""}`,
    llm.fallback ? "rule" : "openai",
    llm.latencyMs,
    llm.fallback,
    actor.jewellerId
  );

  // P10-02 (N1): both roles may parse a sentence, but the dropdown a jeweller
  // matches against is their own shop's karigars, and a karigar only ever
  // matches themselves.
  const karigars = await db.karigar.findMany({
    where:
      actor.role === "jeweller"
        ? { slips: { some: { jewellerId: actor.jewellerId } } }
        : { id: actor.karigarId },
    orderBy: { createdAt: "asc" },
  });
  const matched = matchKarigar(text, karigars);

  const missing: string[] = [];
  if (!parsed.weight) missing.push("weight (say it like '25.4 grams')");
  if (!parsed.purity) missing.push("purity (say it like '22K')");
  if (!parsed.due) missing.push("due date (say it like 'due 12 Nov')");
  if (!matched) missing.push("karigar name (say it like 'for Ravi Kumar')");

  const heard =
    `Heard: ${parsed.weight ? `${parsed.weight} g` : "weight not caught"}, ` +
    `${parsed.purity ?? "purity not caught"}, ` +
    `${parsed.job ? `job "${parsed.job}"` : "job not named"}, ` +
    `${matched ? `for ${matched.name}` : "karigar not named"}, ` +
    `${parsed.wedding ? "wedding order" : "regular order"}, ` +
    `${parsed.due ? `due ${new Date(parsed.due).toLocaleDateString("en-IN", { day: "numeric", month: "short" })}` : "due date not caught"}` +
    (parsed.wastage ? `, wastage ${parsed.wastage}%` : "") +
    ".";

  return NextResponse.json({
    parsed,
    source,
    aiError: llm.fallback ? (llm.error ?? "Model unavailable") : undefined,
    karigarId: matched?.id ?? null,
    karigarName: matched?.name ?? null,
    heard,
    missing,
    note: missing.length
      ? `I filled what I could. Please add: ${missing.join(", ")}.`
      : "Slip filled. Check the numbers with the karigar before you tap.",
  });
}
