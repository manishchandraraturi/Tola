// P6-01: the LLM seam for the agentic layer. Everything here is optional by
// design — with no key, a slow model or a malformed reply, callLlm reports a
// fallback result and every caller keeps its deterministic answer.
import { z } from "zod";

export interface LlmResult<T> {
  data: T | null;
  fallback: boolean;
  error?: string;
  latencyMs: number;
}

const DEFAULT_BASE_URL = "https://api.openai.com/v1";
const DEFAULT_MODEL = "gpt-4o-mini";

/**
 * Watchdog that both aborts the request and settles the promise, so a fetch
 * that ignores its AbortSignal can never hang a caller past `ms`.
 */
function withTimeout<T>(work: Promise<T>, ms: number, controller: AbortController): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      controller.abort();
      reject(new Error(`LLM timed out after ${ms}ms`));
    }, ms);
    work.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function callLlm<T>(
  prompt: string,
  schema: z.ZodType<T>,
  timeoutMs = 5000
): Promise<LlmResult<T>> {
  const apiKey = process.env.OPENAI_API_KEY;
  if (!apiKey) {
    return { data: null, fallback: true, error: "No API key", latencyMs: 0 };
  }

  const baseUrl = (process.env.OPENAI_BASE_URL || DEFAULT_BASE_URL).replace(/\/+$/, "");
  const model = process.env.OPENAI_MODEL || DEFAULT_MODEL;
  const startedAt = Date.now();
  const latencyMs = () => Date.now() - startedAt;

  const controller = new AbortController();

  try {
    const request = fetch(`${baseUrl}/chat/completions`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model,
        temperature: 0,
        response_format: { type: "json_object" },
        messages: [
          {
            role: "system",
            content: "You answer with a single JSON object and nothing else. No prose, no code fences.",
          },
          { role: "user", content: prompt },
        ],
      }),
      signal: controller.signal,
    });

    const res = await withTimeout(request, timeoutMs, controller);
    if (!res.ok) throw new Error(`LLM request failed with HTTP ${res.status}`);

    const payload = (await res.json()) as {
      choices?: Array<{ message?: { content?: string | null } }>;
    };
    const content = payload.choices?.[0]?.message?.content;
    if (!content) throw new Error("LLM replied without content");

    const parsed = schema.safeParse(JSON.parse(content));
    if (!parsed.success) {
      return {
        data: null,
        fallback: true,
        error: `LLM output failed validation: ${parsed.error.message}`,
        latencyMs: latencyMs(),
      };
    }

    return { data: parsed.data, fallback: false, latencyMs: latencyMs() };
  } catch (err) {
    const aborted = err instanceof Error && err.name === "AbortError";
    const message = aborted
      ? `LLM timed out after ${timeoutMs}ms`
      : err instanceof Error
        ? err.message
        : String(err);
    return { data: null, fallback: true, error: message, latencyMs: latencyMs() };
  }
}
