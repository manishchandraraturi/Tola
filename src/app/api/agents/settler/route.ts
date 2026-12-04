import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { appendLedger, buildUpiLink, makingCharges } from "@/lib/tola";
import { requireJeweller } from "@/lib/auth";
import { callLlm, callLyzrJson } from "@/lib/llm";
import { cacheKey } from "@/lib/ai-cache";
import { logAgentRun } from "@/lib/agent-log";
import {
  deterministicSettlementSummary,
  isAccusatory,
  settlerPrompt,
  type SettlerSummaryInput,
} from "@/lib/agents";

export const dynamic = "force-dynamic";

const SummarySchema = z.object({ summary: z.string() });

// Settler: builds both statements, starts the payment clock, sends the UPI link,
// waits for both approvals.
export async function POST(req: NextRequest) {
  const actor = await requireJeweller(req);
  if (actor instanceof NextResponse) return actor;
  const body = await req.json();
  const slipId = String(body.slipId ?? "");
  const slip = await db.slip.findUnique({ where: { id: slipId }, include: { karigar: true } });
  if (!slip) return NextResponse.json({ error: "Slip not found." }, { status: 404 });
  if (slip.status !== "RETURNED")
    return NextResponse.json({ error: "Settler works on slips that are back and weighed." }, { status: 400 });
  if (slip.disputed)
    return NextResponse.json(
      { error: `Slip #${slip.number} has an open dispute — the Settler waits until it is resolved.` },
      { status: 409 }
    );

  const amount = slip.makingCharges ?? makingCharges(slip.weightGrams, slip.labourRatePerGram);
  const wastage = slip.wastageActualPct ?? 0;
  const startedAt = new Date();

  const statement = {
    karigarName: slip.karigar.name,
    slipNumber: slip.number,
    lines: [
      `Gold issued: ${slip.weightGrams.toFixed(2)} g, ${slip.purity}`,
      `Finished piece returned: ${(slip.pieceWeightGrams ?? 0).toFixed(2)} g`,
      `Scrap recovered: ${(slip.scrapWeightGrams ?? 0).toFixed(2)} g`,
      `Wastage: ${wastage}% (agreed ${slip.wastageAgreedPct}%)`,
      `Making charges payable: Rs ${amount.toLocaleString("en-IN")}`,
      `Paid on approval of both sides, by UPI.`,
    ],
    // P10-04 (N5): no `<phone>@upi` guess. Without the karigar's own UPI id
    // the statement carries no link and says why.
    upiLink: slip.karigar.upiId
      ? buildUpiLink({
          payeeVpa: slip.karigar.upiId,
          payeeName: slip.karigar.name,
          amount,
          note: `Tola slip ${slip.number}`,
        })
      : null,
    upiMessage: slip.karigar.upiId
      ? null
      : "Karigar UPI id missing — ask the karigar to add it",
    clockStartedAt: startedAt.toISOString(),
    waitingFor: [
      ...(slip.jewellerApproved ? [] : ["jeweller"]),
      ...(slip.karigarApproved ? [] : ["karigar"]),
    ],
  };

  await appendLedger(
    "CLOCK",
    `Settler started the payment clock on slip #${slip.number}. Statement ready for both phones (delivery is a later task). UPI link for Rs ${amount.toLocaleString("en-IN")} is ready, waiting for both approvals.`,
    slip.id
  );

  // P6-05: the numbers above are final. Only the wording is drafted, and it has
  // to pass the accusatory guardrail before it can reach the jeweller.
  const summaryInput: SettlerSummaryInput = {
    jewellerName: actor.name,
    karigarName: slip.karigar.name,
    weightGrams: slip.weightGrams,
    pieceWeight: slip.pieceWeightGrams ?? 0,
    scrapWeight: slip.scrapWeightGrams ?? 0,
    wastageAgreedPct: slip.wastageAgreedPct,
    wastageActualPct: wastage,
    labourRatePerGram: slip.labourRatePerGram,
    makingCharges: amount,
  };

  let summary = deterministicSettlementSummary(summaryInput, {
    slipNumber: slip.number,
    purity: slip.purity,
  });
  let source: "lyzr" | "llm" | "rule" = "rule";
  let latencyMs = 0;

  const prompt = settlerPrompt(summaryInput);
  // P10-08a/P10-08b: the same prompt, the same shop → one paid call a day, and
  // the Lyzr agent gets the first try. Every drafted sentence still has to pass
  // the accusatory guardrail before it can reach the jeweller.
  const aiKey = cacheKey(actor.jewellerId ?? "", prompt);

  if (process.env.LYZR_API_KEY && process.env.LYZR_AGENT_ID_SETTLER) {
    const lyzr = await callLyzrJson(prompt, SummarySchema, 4000, aiKey, "LYZR_AGENT_ID_SETTLER");
    latencyMs += lyzr.latencyMs;
    const drafted = lyzr.data?.summary.trim();
    if (!lyzr.fallback && drafted && !isAccusatory(drafted)) {
      summary = drafted;
      source = "lyzr";
    }
  }

  if (source === "rule") {
    const llm = await callLlm(prompt, SummarySchema, 4000, aiKey);
    latencyMs += llm.latencyMs;
    if (!llm.fallback && llm.data) {
      const drafted = llm.data.summary.trim();
      if (drafted && !isAccusatory(drafted)) {
        summary = drafted;
        source = "llm";
      }
    }
  }

  await logAgentRun(
    "Settler",
    `Slip #${slip.number} · ${slip.job}`,
    `${source} · Rs ${amount}`,
    source === "lyzr" ? "lyzr" : source === "llm" ? "openai" : "rule",
    latencyMs,
    source === "rule",
    actor.jewellerId
  );

  return NextResponse.json({ statement, summary, source });
}
