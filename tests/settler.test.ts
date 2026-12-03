// P6-05 tests: the Settler's summary may be reworded by the model, but the
// money on the statement and the guardrail around the wording are ours.
import { describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { callLlm } from "@/lib/llm";
import { deterministicSettlementSummary, settlerPrompt } from "@/lib/agents";

vi.mock("@/lib/auth", () => ({
  requireJeweller: async () => ({ role: "jeweller", actorString: "jeweller", name: "Meena Jewellers" }),
}));
vi.mock("@/lib/llm", () => ({ callLlm: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    slip: {
      findUnique: async () => ({
        id: "slip-42",
        number: 42,
        status: "RETURNED",
        disputed: false,
        weightGrams: 25.4,
        purity: "22K",
        pieceWeightGrams: 24.1,
        scrapWeightGrams: 0.54,
        wastageAgreedPct: 3,
        wastageActualPct: 3,
        labourRatePerGram: 380,
        makingCharges: null,
        jewellerApproved: false,
        karigarApproved: false,
        karigar: {
          id: "karigar-1",
          name: "Ravi Kumar",
          phone: "+91 98450 11223",
          // P10-04 (N5): a real payee address; the app no longer guesses one.
          upiId: "ravi.kumar@upi",
        },
      }),
    },
  },
}));
vi.mock("@/lib/tola", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/tola")>();
  return { ...actual, appendLedger: vi.fn(async () => ({})) };
});

import { POST as settlerRoute } from "@/app/api/agents/settler/route";

type Body = {
  statement: {
    karigarName: string;
    slipNumber: number;
    lines: string[];
    upiLink: string;
    clockStartedAt: string;
    waitingFor: string[];
  };
  summary: string;
  source: string;
};

async function runSettler(): Promise<Body> {
  const res = await settlerRoute(
    new NextRequest("http://localhost/api/agents/settler", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ slipId: "slip-42" }),
    })
  );
  expect(res.status).toBe(200);
  return (await res.json()) as Body;
}

describe("Settler summary", () => {
  it("returns the model's summary and marks it llm, leaving the numbers alone", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: { summary: "Settlement: 25.4g issued, 0.76g wastage, Rs 9,650 owed." },
      fallback: false,
      latencyMs: 30,
    });

    const body = await runSettler();

    expect(body.source).toBe("llm");
    expect(body.summary).toBe("Settlement: 25.4g issued, 0.76g wastage, Rs 9,650 owed.");

    // The deterministic statement is unchanged by the rewrite.
    expect(body.statement.slipNumber).toBe(42);
    expect(body.statement.karigarName).toBe("Ravi Kumar");
    expect(body.statement.lines[0]).toBe("Gold issued: 25.40 g, 22K");
    expect(body.statement.lines[1]).toBe("Finished piece returned: 24.10 g");
    expect(body.statement.lines[2]).toBe("Scrap recovered: 0.54 g");
    expect(body.statement.lines[3]).toBe("Wastage: 3% (agreed 3%)");
    expect(body.statement.lines[4]).toBe("Making charges payable: Rs 9,650");
    expect(body.statement.upiLink).toContain("am=9650");
    expect(body.statement.waitingFor).toEqual(["jeweller", "karigar"]);
  });

  it("falls back to the deterministic summary when the model is unavailable", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: null,
      fallback: true,
      error: "No API key",
      latencyMs: 0,
    });

    const body = await runSettler();

    expect(body.source).toBe("rule");
    expect(body.summary).toContain("Slip #42");
    expect(body.summary).toContain("25.40 g of 22K issued");
    expect(body.summary).toContain("Rs 9,650");
    expect(body.summary).toContain("3% against 3% agreed");
    expect(body.statement.lines[4]).toBe("Making charges payable: Rs 9,650");
  });

  it("throws away an accusatory summary and keeps the template", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: { summary: "The karigar stole gold on this job. Pay Rs 9,660." },
      fallback: false,
      latencyMs: 11,
    });

    const body = await runSettler();

    expect(body.source).toBe("rule");
    expect(body.summary).toContain("Slip #42");
    expect(JSON.stringify(body)).not.toMatch(/stole/i);
  });

  it("sends every number to the prompt and forbids inventing amounts", () => {
    const input = {
      jewellerName: "Meena Jewellers",
      karigarName: "Ravi Kumar",
      weightGrams: 25.4,
      pieceWeight: 24.1,
      scrapWeight: 0.54,
      wastageAgreedPct: 3,
      wastageActualPct: 3,
      labourRatePerGram: 380,
      makingCharges: 9650,
    };

    const prompt = settlerPrompt(input);
    expect(prompt).toContain("Do NOT invent any numbers");
    expect(prompt).toContain("Do NOT add amounts");
    expect(prompt).toContain("25.40 g");
    expect(prompt).toContain("24.10 g");
    expect(prompt).toContain("0.54 g");
    expect(prompt).toContain("Rs 9,650");
    // P10-04 (N12): names never go to the model.
    expect(prompt).not.toContain("Meena Jewellers");
    expect(prompt).not.toContain("Ravi Kumar");
  });

  it("builds the template summary from the same figures", () => {
    const summary = deterministicSettlementSummary(
      {
        jewellerName: "Meena Jewellers",
        karigarName: "Ravi Kumar",
        weightGrams: 25.4,
        pieceWeight: 24.1,
        scrapWeight: 0.54,
        wastageAgreedPct: 3,
        wastageActualPct: 3.5,
        labourRatePerGram: 380,
        makingCharges: 9650,
      },
      { slipNumber: 42, purity: "22K" }
    );

    expect(summary).toContain("Slip #42 for Ravi Kumar");
    expect(summary).toContain("3.5% against 3% agreed");
    expect(summary).toContain("Rs 380 per gram");
    expect(summary).toContain("Rs 9,650");
    expect(summary).not.toMatch(/theft|stole|fraud|cheat|suspicious/i);
  });
});
