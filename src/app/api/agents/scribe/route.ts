import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { scribeParse, matchKarigar } from "@/lib/tola";
import { requireSession } from "@/lib/auth";
import { callLlm, callLyzrJson } from "@/lib/llm";
import { cacheKey } from "@/lib/ai-cache";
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

// P10-08b: the Scribe's own Lyzr agent may leave a field out; anything it does
// answer is merged into the regex parse, and the regex value stands otherwise.
const LyzrScribeSchema = z.object({
  weightGrams: z.number().nullable(),
  purity: z.string().nullable(),
  job: z.string().nullable(),
  dueDate: z.string().nullable(),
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
  let source: "lyzr" | "llm" | "regex" = "regex";
  let latencyMs = 0;
  let aiError: string | undefined;

  const prompt = scribePrompt(text);
  // P10-08b: the Scribe's dedicated agent, when it is configured. Its answer is
  // a partial draft, so it only fills the fields it actually returns.
  if (process.env.LYZR_API_KEY && process.env.LYZR_AGENT_ID_SCRIBE) {
    const lyzr = await callLyzrJson(
      prompt,
      LyzrScribeSchema,
      5000,
      cacheKey(actor.jewellerId ?? "", prompt),
      "LYZR_AGENT_ID_SCRIBE"
    );
    latencyMs += lyzr.latencyMs;
    if (!lyzr.fallback && lyzr.data) {
      const dueMs = lyzr.data.dueDate ? Date.parse(lyzr.data.dueDate) : NaN;
      parsed = {
        ...parsed,
        ...(lyzr.data.weightGrams !== null ? { weight: lyzr.data.weightGrams } : {}),
        ...(lyzr.data.purity !== null
          ? { purity: normalisePurity(lyzr.data.purity) ?? parsed.purity }
          : {}),
        ...(lyzr.data.job?.trim() ? { job: lyzr.data.job.trim() } : {}),
        // An unparseable date is worse than the regex's silence: keep what we had.
        ...(Number.isFinite(dueMs) ? { due: new Date(dueMs).toISOString() } : {}),
      };
      source = "lyzr";
    } else {
      aiError = lyzr.error;
    }
  }

  if (source === "regex") {
    const llm = await callLlm(prompt, ScribeDraftSchema, 5000, cacheKey(actor.jewellerId ?? "", prompt));
    latencyMs += llm.latencyMs;
    if (!llm.fallback && llm.data) {
      const dueMs = Date.parse(llm.data.dueDate);
      parsed = {
        ...parsed,
        weight: llm.data.weightGrams,
        purity: normalisePurity(llm.data.purity) ?? parsed.purity,
        job: llm.data.job.trim() || parsed.job,
        ...(Number.isFinite(dueMs) ? { due: new Date(dueMs).toISOString() } : {}),
      };
      source = "llm";
    } else {
      aiError = llm.error;
    }
  }

  await logAgentRun(
    "Scribe",
    text,
    `${source}${parsed.weight ? ` · ${parsed.weight} g` : ""}`,
    source === "lyzr" ? "lyzr" : source === "llm" ? "openai" : "rule",
    latencyMs,
    source === "regex",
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
    aiError: source === "regex" ? (aiError ?? "Model unavailable") : undefined,
    karigarId: matched?.id ?? null,
    karigarName: matched?.name ?? null,
    heard,
    missing,
    note: missing.length
      ? `I filled what I could. Please add: ${missing.join(", ")}.`
      : "Slip filled. Check the numbers with the karigar before you tap.",
  });
}
