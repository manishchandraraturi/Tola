// P5 tests: trade-wide wastage benchmarks, structured fair-wastage verdicts,
// and a copy-lint guard that scans the app for accusatory words.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { PrismaClient } from "@prisma/client";
import {
  BENCHMARK_SOURCE,
  DEFAULT_WASTAGE_BENCHMARKS,
  ensureBenchmarks,
  fairVerdict,
  jobKeyword,
  lookupBenchmark,
  pairBand,
} from "@/lib/tola";
import { isAccusatory } from "@/lib/agents";
import { callLlm, callLyzrAgent } from "@/lib/llm";

// P6-03: the agent route calls the LLM. Keep it offline — a fake session, one
// returned slug, and a mocked callLlm we drive per test.
vi.mock("@/lib/auth", () => ({
  requireSession: async () => ({ role: "jeweller", actorString: "jeweller", name: "Test Shop" }),
}));
vi.mock("@/lib/llm", () => ({ callLlm: vi.fn(), callLyzrAgent: vi.fn() }));
vi.mock("@/lib/db", () => ({
  db: {
    karigar: {
      findMany: async () => [
        {
          id: "ravi",
          name: "Ravi Kumar",
          slips: [
            {
              number: 215,
              job: "Bangle set",
              status: "RETURNED",
              wastageAgreedPct: 3,
              wastageActualPct: 6,
            },
          ],
        },
      ],
    },
    wastageBenchmark: {
      findMany: async () => [
        { keyword: "bangle", minPct: 2.8, maxPct: 4.8, avgPct: 3.7, source: "demo" },
      ],
      upsert: async () => ({}),
    },
  },
}));

import { GET as fairWastageRoute } from "@/app/api/agents/fairwastage/route";

const BENCHMARKS = [
  { keyword: "necklace", minPct: 2.2, maxPct: 4.6, avgPct: 3.4, source: "demo" },
  { keyword: "bangle", minPct: 2.8, maxPct: 4.8, avgPct: 3.7, source: "demo" },
  { keyword: "ring", minPct: 2.0, maxPct: 4.0, avgPct: 3.0, source: "demo" },
];

const FORBIDDEN = /\b(theft|fraud|cheat|cheating|suspicious|thief|steal|stealing)\b/i;

describe("Wastage benchmark lookup", () => {
  it("matches a job to its keyword, case-insensitively", () => {
    expect(jobKeyword("Necklace set", BENCHMARKS)).toBe("necklace");
    expect(jobKeyword("Bangle set (2)", BENCHMARKS)).toBe("bangle");
    expect(jobKeyword("Ring set (2)", BENCHMARKS)).toBe("ring");
    expect(jobKeyword("Pendant", BENCHMARKS)).toBeNull();
  });

  it("returns the benchmark range with its editable source label", () => {
    const b = lookupBenchmark("Anklet pair", DEFAULT_WASTAGE_BENCHMARKS);
    expect(b).not.toBeNull();
    expect(b!.keyword).toBe("anklet");
    expect(b!.minPct).toBe(2.6);
    expect(b!.maxPct).toBe(4.4);
    expect(b!.source).toContain("demo assumption");
  });

  it("ships the five expected keywords", () => {
    expect(DEFAULT_WASTAGE_BENCHMARKS.map((b) => b.keyword)).toEqual([
      "necklace",
      "bangle",
      "ring",
      "anklet",
      "jhumka",
    ]);
  });
});

describe("Pair band", () => {
  it("uses median and quartiles for a settled sample", () => {
    const band = pairBand([2, 3, 4, 5]);
    expect(band.n).toBe(4);
    expect(band.median).toBe(3.5);
    expect(band.q1).toBe(2.75);
    expect(band.q3).toBe(4.25);
    expect(band.min).toBe(2);
    expect(band.max).toBe(5);
    expect(band.avg).toBe(3.5);
  });
});

describe("Structured fair verdicts", () => {
  it("returns ok inside the agreed tolerance", () => {
    const v = fairVerdict({
      job: "Necklace set",
      agreed: 4,
      actual: 4.1,
      history: [3.6, 3.9, 4.2, 4.0],
      benchmarks: BENCHMARKS,
    });
    expect(v.level).toBe("ok");
    expect(v.used).toBe("pair");
    expect(v.pair?.n).toBe(4);
    expect(v.text).toContain("Nothing odd");
    expect(v.evidence).toContain("4.1%");
  });

  it("flags light wastage plainly (returning more than expected)", () => {
    const v = fairVerdict({ job: "Ring set", agreed: 4, actual: 2.5, history: [], benchmarks: BENCHMARKS });
    expect(v.level).toBe("light");
    expect(v.used).toBe("benchmark");
    expect(v.text).toContain("more metal came back");
    expect(v.text).toContain("2.5%");
    expect(v.text).toContain("4%");
  });

  it("flags heavy wastage inside the range", () => {
    const v = fairVerdict({ job: "Necklace set", agreed: 3, actual: 4.2, history: [], benchmarks: BENCHMARKS });
    expect(v.level).toBe("heavy");
    expect(v.text).toContain("4.2%");
  });

  it("flags odd wastage above the usual range, without accusing", () => {
    const v = fairVerdict({ job: "Bangle set", agreed: 3, actual: 6, history: [], benchmarks: BENCHMARKS });
    expect(v.level).toBe("odd");
    expect(v.text).toContain("not an accusation");
    expect(v.evidence).toContain("6%");
  });

  it("says no-history when there is neither history nor a benchmark", () => {
    const v = fairVerdict({ job: "Pendant", agreed: 3, actual: 3.5, history: [] });
    expect(v.level).toBe("no-history");
    expect(v.used).toBe("none");
  });

  it("uses pair history once there are 4+ settled jobs instead of the benchmark", () => {
    const v = fairVerdict({
      job: "Necklace set",
      agreed: 3,
      actual: 3.4,
      history: [3.2, 3.3, 3.4, 3.5],
      benchmarks: BENCHMARKS,
    });
    expect(v.used).toBe("pair");
    expect(v.pair?.n).toBe(4);
    expect(v.text).toContain("settled jobs");
  });

  it("keeps every verdict text and evidence free of accusatory words", () => {
    const samples: Array<[number, number, number[]]> = [
      [4, 4, [3.9, 4, 4.1, 4.05]],
      [4, 2, []],
      [3, 4.2, []],
      [3, 7, []],
      [3, 3.5, []],
    ];
    for (const [agreed, actual, history] of samples) {
      const v = fairVerdict({ job: "Necklace set", agreed, actual, history, benchmarks: BENCHMARKS });
      expect(v.text).not.toMatch(FORBIDDEN);
      expect(v.evidence).not.toMatch(FORBIDDEN);
    }
  });
});

describe("Benchmark rows in the database", () => {
  let dir = "";
  let client: PrismaClient;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "tola-fair-"));
    const url = `file:${path.join(dir, "fair.db").replace(/\\/g, "/")}`;
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
      { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" }
    );
    client = new PrismaClient({ datasources: { db: { url } } });
  }, 120_000);

  afterAll(async () => {
    await client?.$disconnect();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  it("seeds the five benchmarks with the editable demo source", async () => {
    await ensureBenchmarks(client);
    const rows = await client.wastageBenchmark.findMany({ orderBy: { keyword: "asc" } });
    expect(rows.map((r) => r.keyword)).toEqual(["anklet", "bangle", "jhumka", "necklace", "ring"]);
    for (const r of rows) expect(r.source).toBe(BENCHMARK_SOURCE);
  });

  it("does not overwrite an edited benchmark on re-seed (editable)", async () => {
    await client.wastageBenchmark.update({ where: { keyword: "necklace" }, data: { minPct: 1.1 } });
    await ensureBenchmarks(client);
    const row = await client.wastageBenchmark.findUnique({ where: { keyword: "necklace" } });
    expect(row!.minPct).toBe(1.1);
  });
});

describe("Copy lint: no accusatory words in app code or UI copy", () => {
  function walk(dir: string): string[] {
    const out: string[] = [];
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(p));
      else if (/\.(ts|tsx)$/.test(entry.name)) out.push(p);
    }
    return out;
  }

  // P6-03: src/lib/agents.ts is the guardrail blocklist — the one file that has
  // to name what it blocks. Everything else stays clean.
  const guardrail = () => path.resolve(process.cwd(), "src", "lib", "agents.ts");

  it("finds zero forbidden words under src/, apart from the guardrail blocklist", () => {
    const root = path.resolve(process.cwd(), "src");
    const files = walk(root);
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter(
      (f) => path.resolve(f) !== guardrail() && FORBIDDEN.test(fs.readFileSync(f, "utf8"))
    );
    expect(offenders).toEqual([]);
  });

  it("keeps the exemption to the blocklist itself", () => {
    expect(fs.readFileSync(guardrail(), "utf8")).toMatch(FORBIDDEN);
  });
});

// ---- P6-03: the explainer may reword, never accuse ------------------------------

describe("Fair-wastage explainer guardrail", () => {
  type Flag = { slipNumber: number; level: string; text: string; evidence: string; source: string };
  type Body = { bands: Array<{ flags: Flag[] }>; summary: string };

  // P9-08: each test states whether Lyzr is configured, so the route never
  // depends on whatever happens to be in the developer's environment.
  beforeEach(() => {
    vi.stubEnv("LYZR_API_KEY", "");
    vi.stubEnv("LYZR_AGENT_ID", "");
    vi.mocked(callLlm).mockReset();
    vi.mocked(callLyzrAgent).mockReset();
    vi.mocked(callLyzrAgent).mockResolvedValue({
      data: null,
      fallback: true,
      error: "No Lyzr keys",
      latencyMs: 0,
    });
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  async function readRoute(): Promise<Body> {
    const res = await fairWastageRoute(new NextRequest("http://localhost/api/agents/fairwastage"));
    expect(res.status).toBe(200);
    return (await res.json()) as Body;
  }

  it("catches the forbidden words, in any case", () => {
    expect(isAccusatory("The karigar stole gold from the scrap.")).toBe(true);
    expect(isAccusatory("This pattern looks like FRAUD.")).toBe(true);
    expect(isAccusatory("A suspicious shortfall.")).toBe(true);
    expect(isAccusatory("Cheating on the weights")).toBe(true);
    expect(isAccusatory("Wastage came in heavier than agreed; worth a word.")).toBe(false);
    expect(isAccusatory("")).toBe(false);
  });

  it("uses the model's explanation and says so, keeping level and evidence", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: {
        explanation:
          "Wastage came in at 6%, above the agreed 3% and above the usual bangle range. Check the scale together before approving.",
      },
      fallback: false,
      latencyMs: 12,
    });

    const body = await readRoute();
    const flag = body.bands[0].flags[0];

    expect(flag.source).toBe("llm");
    expect(flag.text).toContain("Check the scale together");
    // The decision itself is untouched.
    expect(flag.level).toBe("odd");
    expect(flag.evidence).toContain("6%");
  });

  it("throws the model's text away when it accuses, and keeps the template", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: { explanation: "The karigar stole gold on this job." },
      fallback: false,
      latencyMs: 9,
    });

    const body = await readRoute();
    const flag = body.bands[0].flags[0];

    expect(flag.source).toBe("rule");
    expect(flag.text).toContain("not an accusation");
    expect(flag.text).not.toMatch(/stole/i);
    expect(JSON.stringify(body)).not.toMatch(/stole/i);
  });

  it("keeps the template when the model is unavailable", async () => {
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: null,
      fallback: true,
      error: "No API key",
      latencyMs: 0,
    });

    const body = await readRoute();
    const flag = body.bands[0].flags[0];

    expect(flag.source).toBe("rule");
    expect(flag.text).toContain("not an accusation");
  });
});

// ---- P9-08: the Lyzr agent seam ------------------------------------------------

describe("Lyzr agent client", () => {
  const realModule = () => vi.importActual<typeof import("@/lib/llm")>("@/lib/llm");

  function jsonResponse(body: unknown, status = 200) {
    return new Response(JSON.stringify(body), {
      status,
      headers: { "Content-Type": "application/json" },
    });
  }

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("falls back without calling out when a key is missing", async () => {
    vi.stubEnv("LYZR_API_KEY", "secret-key");
    vi.stubEnv("LYZR_AGENT_ID", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const { callLyzrAgent: real } = await realModule();
    const result = await real("evidence");

    expect(result).toEqual({ data: null, fallback: true, error: "No Lyzr keys", latencyMs: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("posts the documented payload and parses the nested explanation", async () => {
    vi.stubEnv("LYZR_API_KEY", "secret-key");
    vi.stubEnv("LYZR_AGENT_ID", "agent-123");
    const fetchMock = vi.fn(async () =>
      jsonResponse({ response: JSON.stringify({ explanation: "  Wastage at 6%, look together.  " }) })
    );
    vi.stubGlobal("fetch", fetchMock);

    const { callLyzrAgent: real } = await realModule();
    const result = await real("the evidence");

    expect(result.fallback).toBe(false);
    expect(result.data).toEqual({ explanation: "Wastage at 6%, look together." });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://agent-prod.studio.lyzr.ai/v3/inference/chat/");
    expect(init.method).toBe("POST");
    const headers = init.headers as Record<string, string>;
    expect(headers["x-api-key"]).toBe("secret-key");
    expect(headers["Content-Type"]).toBe("application/json");
    // P10-04 (N6): the session id is fresh per call, never a shared constant.
    const sent = JSON.parse(String(init.body)) as Record<string, unknown>;
    expect(sent.user_id).toBe("tola");
    expect(sent.agent_id).toBe("agent-123");
    expect(sent.session_id).toMatch(/^tola-[0-9a-f-]{36}$/);
    expect(sent.message).toBe("the evidence");
  });

  it("falls back on a rate limit and a malformed reply, without leaking the key", async () => {
    vi.stubEnv("LYZR_API_KEY", "secret-key");
    vi.stubEnv("LYZR_AGENT_ID", "agent-123");
    const { callLyzrAgent: real } = await realModule();

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ detail: "rate limited" }, 429)));
    const limited = await real("evidence");
    expect(limited.fallback).toBe(true);
    expect(limited.data).toBeNull();
    expect(limited.error).toContain("429");

    vi.stubGlobal("fetch", vi.fn(async () => jsonResponse({ response: "not json at all" })));
    const malformed = await real("evidence");
    expect(malformed.fallback).toBe(true);
    expect(malformed.error).toContain("JSON");

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => jsonResponse({ response: JSON.stringify({ text: "no explanation key" }) }))
    );
    const wrongShape = await real("evidence");
    expect(wrongShape.fallback).toBe(true);
    expect(wrongShape.data).toBeNull();

    for (const outcome of [limited, malformed, wrongShape]) {
      expect(JSON.stringify(outcome)).not.toContain("secret-key");
    }
  });

  it("gives up after timeoutMs instead of hanging the route", async () => {
    vi.stubEnv("LYZR_API_KEY", "secret-key");
    vi.stubEnv("LYZR_AGENT_ID", "agent-123");
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init: RequestInit) =>
          new Promise((_resolve, reject) => {
            init.signal?.addEventListener("abort", () => {
              const err = new Error("aborted");
              err.name = "AbortError";
              reject(err);
            });
          })
      )
    );

    const { callLyzrAgent: real } = await realModule();
    const startedAt = Date.now();
    const result = await real("evidence", 30);

    expect(result.fallback).toBe(true);
    expect(result.error).toMatch(/timed out after 30ms/i);
    expect(Date.now() - startedAt).toBeLessThan(2000);
  });
});

describe("Fair-wastage route with Lyzr", () => {
  type Flag = { level: string; text: string; source: string };
  type Body = { bands: Array<{ flags: Flag[] }> };

  async function readRoute(): Promise<Body> {
    const res = await fairWastageRoute(new NextRequest("http://localhost/api/agents/fairwastage"));
    expect(res.status).toBe(200);
    return (await res.json()) as Body;
  }

  beforeEach(() => {
    vi.stubEnv("LYZR_API_KEY", "secret-key");
    vi.stubEnv("LYZR_AGENT_ID", "agent-123");
    vi.mocked(callLlm).mockReset();
    vi.mocked(callLyzrAgent).mockReset();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("answers from Lyzr first and marks the source", async () => {
    vi.mocked(callLyzrAgent).mockResolvedValueOnce({
      data: { explanation: "Wastage at 6% is above the usual bangle range. Check the scale together." },
      fallback: false,
      latencyMs: 41,
    });

    const flag = (await readRoute()).bands[0].flags[0];

    expect(flag.source).toBe("lyzr");
    expect(flag.text).toContain("Check the scale together");
    expect(flag.level).toBe("odd");
    expect(callLlm).not.toHaveBeenCalled();
    // P10-08a: the route now also passes the per-shop cache key (the third arg).
    expect(callLyzrAgent).toHaveBeenCalledWith(
      expect.stringContaining("6%"),
      8000,
      expect.any(String)
    );
  });

  it("drops to the LLM when Lyzr is unavailable", async () => {
    vi.mocked(callLyzrAgent).mockResolvedValueOnce({
      data: null,
      fallback: true,
      error: "Lyzr request failed with HTTP 429",
      latencyMs: 12,
    });
    vi.mocked(callLlm).mockResolvedValueOnce({
      data: { explanation: "Wastage came in at 6%, above the agreed 3%. Worth a look." },
      fallback: false,
      latencyMs: 9,
    });

    const flag = (await readRoute()).bands[0].flags[0];

    expect(flag.source).toBe("llm");
    expect(flag.text).toContain("Worth a look");
  });

  it("keeps the rule text when both fail, and refuses accusatory Lyzr copy", async () => {
    vi.mocked(callLyzrAgent).mockResolvedValueOnce({
      data: { explanation: "The karigar stole gold here." },
      fallback: false,
      latencyMs: 20,
    });
    vi.mocked(callLlm).mockResolvedValueOnce({ data: null, fallback: true, error: "down", latencyMs: 5 });

    const flag = (await readRoute()).bands[0].flags[0];

    expect(flag.source).toBe("rule");
    expect(flag.text).toContain("not an accusation");
    expect(flag.text).not.toMatch(/stole/i);
  });
});
