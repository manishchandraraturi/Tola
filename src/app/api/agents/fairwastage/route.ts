import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { db } from "@/lib/db";
import { ensureBenchmarks, fairVerdict, pairBand } from "@/lib/tola";
import { requireSession } from "@/lib/auth";
import { callLlm } from "@/lib/llm";
import { logAgentRun } from "@/lib/agent-log";
import { fairWastagePrompt, isAccusatory } from "@/lib/agents";

export const dynamic = "force-dynamic";

const round2 = (n: number) => Math.round(n * 100) / 100;
const avg = (xs: number[]) => (xs.length ? round2(xs.reduce((a, b) => a + b, 0) / xs.length) : null);

const ExplanationSchema = z.object({ explanation: z.string() });

// Fair-wastage v2: compares each job with that pair's settled history AND a
// trade-wide range. Flags light and heavy wastage in plain words. Never accuses.
export async function GET(req: NextRequest) {
  const actor = await requireSession(req);
  if (actor instanceof NextResponse) return actor;
  await ensureBenchmarks(db);

  const karigars = await db.karigar.findMany({ include: { slips: true } });
  const benchmarks = await db.wastageBenchmark.findMany({ orderBy: { keyword: "asc" } });

  const bands = await Promise.all(karigars.map(async (k) => {
    const settled = k.slips.filter(
      (s) => s.status === "SETTLED" && s.wastageActualPct !== null
    );
    const vals = settled.map((s) => s.wastageActualPct as number);
    const returned = k.slips.filter(
      (s) => s.status === "RETURNED" && s.wastageActualPct !== null
    );

    const actualAvg = avg(vals);
    const agreedAvg = avg(returned.map((s) => s.wastageAgreedPct));

    return {
      karigarId: k.id,
      name: k.name,
      jobs: vals.length,
      band: vals.length
        ? { min: Math.min(...vals), max: Math.max(...vals), avg: actualAvg as number }
        : null,
      pairBand: vals.length ? pairBand(vals) : null,
      agreedAvg,
      actualAvg,
      flags: await Promise.all(
        returned.map(async (s) => {
          const verdict = fairVerdict({
            job: s.job,
            agreed: s.wastageAgreedPct,
            actual: s.wastageActualPct as number,
            history: vals,
            benchmarks,
          });

          // P6-03: the model may reword the verdict, never re-decide it. Level
          // and evidence stay exactly as computed; the text is replaced only
          // when the rewrite is safe, so an accusatory sentence never leaves.
          let text = verdict.text;
          let source: "llm" | "rule" = "rule";
          const llm = await callLlm(fairWastagePrompt(verdict.evidence), ExplanationSchema, 4000);
          if (!llm.fallback && llm.data) {
            const explanation = llm.data.explanation.trim();
            if (explanation && !isAccusatory(explanation)) {
              text = explanation;
              source = "llm";
            }
          }

          await logAgentRun(
            "Fair-Wastage",
            verdict.evidence,
            `${verdict.level} · ${source}`,
            llm.fallback ? "rule" : "openai",
            llm.latencyMs,
            llm.fallback,
            actor.jewellerId
          );

          return {
            slipNumber: s.number,
            level: verdict.level,
            text,
            evidence: verdict.evidence,
            source,
          };
        })
      ),
    };
  }));

  const totalFlags = bands.reduce((a, b) => a + b.flags.length, 0);
  return NextResponse.json({
    trade: benchmarks.map((b) => ({
      keyword: b.keyword,
      minPct: b.minPct,
      maxPct: b.maxPct,
      avgPct: b.avgPct,
      source: b.source,
    })),
    bands,
    summary:
      totalFlags > 0
        ? `${totalFlags} job${totalFlags === 1 ? "" : "s"} worth a plain-words look. No accusations, just numbers both sides can see.`
        : "Nothing odd in any pair's history right now.",
  });
}
