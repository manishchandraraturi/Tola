// P6-01: the LLM client is a seam, so its contract is fallback, not failure.
// Every test here proves callLlm resolves with a result instead of throwing.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { callLlm } from "@/lib/llm";

const Verdict = z.object({
  total: z.number(),
  note: z.string(),
});

const completion = (content: unknown) => ({
  ok: true,
  status: 200,
  json: async () => ({
    choices: [
      {
        message: {
          content: typeof content === "string" ? content : JSON.stringify(content),
        },
      },
    ],
  }),
});

beforeEach(() => {
  vi.stubEnv("OPENAI_API_KEY", "test-key");
  vi.stubEnv("OPENAI_BASE_URL", "");
  vi.stubEnv("OPENAI_MODEL", "");
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("callLlm", () => {
  it("returns validated data when the model replies with matching JSON", async () => {
    const fetchMock = vi.fn(async () => completion({ total: 3, note: "clean" }) as unknown as Response);
    vi.stubGlobal("fetch", fetchMock);

    const result = await callLlm("count the slips", Verdict);

    expect(result.fallback).toBe(false);
    expect(result.data).toEqual({ total: 3, note: "clean" });
    expect(result.latencyMs).toBeGreaterThanOrEqual(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.openai.com/v1/chat/completions");
    expect(JSON.parse(String(init.body))).toMatchObject({
      model: "gpt-4o-mini",
      response_format: { type: "json_object" },
    });
  });

  it("falls back when the reply is not valid JSON", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => completion("{not json") as unknown as Response));

    const result = await callLlm("count the slips", Verdict);

    expect(result.fallback).toBe(true);
    expect(result.data).toBeNull();
    expect(typeof result.error).toBe("string");
    expect(result.error!.length).toBeGreaterThan(0);
  });

  it("falls back without calling fetch when no API key is configured", async () => {
    vi.stubEnv("OPENAI_API_KEY", "");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);

    const result = await callLlm("count the slips", Verdict);

    expect(result).toEqual({ data: null, fallback: true, error: "No API key", latencyMs: 0 });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("gives up on a slow model instead of hanging", async () => {
    // A six-second reply, exactly as the task asks, against a 25 ms budget.
    vi.stubGlobal(
      "fetch",
      vi.fn(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((resolve, reject) => {
            const timer = setTimeout(() => resolve(completion({ total: 1, note: "late" }) as unknown as Response), 6000);
            init?.signal?.addEventListener("abort", () => {
              clearTimeout(timer);
              const err = new Error("The operation was aborted");
              err.name = "AbortError";
              reject(err);
            });
          })
      )
    );

    const started = Date.now();
    const result = await callLlm("count the slips", Verdict, 25);

    expect(result.fallback).toBe(true);
    expect(result.data).toBeNull();
    expect(result.error).toMatch(/timed out/i);
    expect(Date.now() - started).toBeLessThan(1000);
  });
});
