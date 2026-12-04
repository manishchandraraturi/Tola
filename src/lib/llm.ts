// P6-01: the LLM seam for the agentic layer. Everything here is optional by
// design — with no key, a slow model or a malformed reply, callLlm reports a
// fallback result and every caller keeps its deterministic answer.
import crypto from "crypto";
import { z } from "zod";
import { checkDailyCap } from "@/lib/ai-cap";
import { getCached, setCached } from "@/lib/ai-cache";

export interface LlmResult<T> {
  data: T | null;
  fallback: boolean;
  error?: string;
  latencyMs: number;
  /** P10-08a: true when this answer came from the 24h cache, not the model. */
  cached?: boolean;
}

/**
 * Every paid call is behind the daily cap and, when the caller supplies a key,
 * the 24h cache. Order: cap, then cache — a capped process still refuses to
 * spend, and a cached answer costs nothing to serve.
 */
const CAP_MESSAGE = "daily cap reached";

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
  timeoutMs = 5000,
  cacheKey?: string
): Promise<LlmResult<T>> {
  const cap = await checkDailyCap();
  if (!cap.allowed) {
    return { data: null, fallback: true, error: CAP_MESSAGE, latencyMs: 0 };
  }

  // Namespaced per seam, so a Lyzr answer can never be served as an LLM one.
  const key = cacheKey ? `llm:${cacheKey}` : undefined;
  if (key) {
    const hit = getCached<LlmResult<T>>(key);
    if (hit) return { ...hit, latencyMs: 0, cached: true };
  }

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

    const result: LlmResult<T> = { data: parsed.data, fallback: false, latencyMs: latencyMs() };
    if (key) setCached(key, result);
    return result;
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

// ---- P9-08: Lyzr agent seam ---------------------------------------------------
//
// Same contract as callLlm: with no keys, a slow host or a reply we cannot read,
// the caller gets `fallback: true` and keeps its own deterministic answer. The
// API key only ever travels in the request header — never in an error string.

export interface LyzrResult {
  data: { explanation: string } | null;
  fallback: boolean;
  error?: string;
  latencyMs: number;
  /** P10-08a: true when this answer came from the 24h cache, not the agent. */
  cached?: boolean;
}

/** P10-08b: the same result shape for an agent that answers with its own JSON. */
export interface LyzrJsonResult<T> {
  data: T | null;
  fallback: boolean;
  error?: string;
  latencyMs: number;
  cached?: boolean;
}

const LYZR_ENDPOINT = "https://agent-prod.studio.lyzr.ai/v3/inference/chat/";
const DEFAULT_LYZR_AGENT_ENV = "LYZR_AGENT_ID";

/** Lyzr hands back the agent's answer as a string; it may arrive fenced. */
function unwrapLyzrJson(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  const text = raw.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  try {
    return JSON.parse(text);
  } catch {
    throw new Error("Lyzr output was not valid JSON");
  }
}

// Trimmed here, the way the Fair-Wastage seam always has: the agent's prose
// arrives padded, and every caller compares it to a sentence we generated.
const ExplanationSchema = z.object({
  explanation: z.string().transform((text) => text.trim()),
});

/**
 * P10-08b: the shared Lyzr seam. Each agent keeps its own id in its own env
 * var (`LYZR_AGENT_ID`, `LYZR_AGENT_ID_SCRIBE`, `LYZR_AGENT_ID_WATCHER`,
 * `LYZR_AGENT_ID_SETTLER`), so a missing id only disables that one agent, and
 * every answer is checked against the caller's schema before it is used.
 */
export async function callLyzrJson<T>(
  prompt: string,
  schema: z.ZodType<T>,
  timeoutMs = 8000,
  cacheKey?: string,
  agentIdEnvVar = DEFAULT_LYZR_AGENT_ENV
): Promise<LyzrJsonResult<T>> {
  const cap = await checkDailyCap();
  if (!cap.allowed) {
    return { data: null, fallback: true, error: CAP_MESSAGE, latencyMs: 0 };
  }

  const key = cacheKey ? `lyzr:${cacheKey}` : undefined;
  if (key) {
    const hit = getCached<LyzrJsonResult<T>>(key);
    // Re-validate before serving: every agent shares the `lyzr:` namespace, so
    // one agent's payload must never be handed to another as its own shape.
    if (hit) {
      const fresh = schema.safeParse(hit.data);
      if (fresh.success) return { ...hit, data: fresh.data, latencyMs: 0, cached: true };
    }
  }

  const apiKey = process.env.LYZR_API_KEY;
  const agentId = process.env[agentIdEnvVar];
  if (!apiKey) {
    return { data: null, fallback: true, error: "No Lyzr keys", latencyMs: 0 };
  }
  if (!agentId) {
    // The pre-P10-08b seam keeps its original wording (a test pins it); each
    // newer agent names its own env var, so a half-configured deploy says
    // which id is missing.
    return {
      data: null,
      fallback: true,
      error:
        agentIdEnvVar === DEFAULT_LYZR_AGENT_ENV
          ? "No Lyzr keys"
          : `No agent id for ${agentIdEnvVar}`,
      latencyMs: 0,
    };
  }

  const startedAt = Date.now();
  const latencyMs = () => Date.now() - startedAt;
  const controller = new AbortController();

  // P10-04 (N6): a fresh session per call. A fixed id let one caller's context
  // bleed into the next (and into another shop's request).
  const sessionId = `tola-${crypto.randomUUID()}`;
  const userId = "tola";

  try {
    const request = fetch(LYZR_ENDPOINT, {
      method: "POST",
      headers: {
        "x-api-key": apiKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        user_id: userId,
        agent_id: agentId,
        session_id: sessionId,
        message: prompt,
      }),
      signal: controller.signal,
    });

    const res = await withTimeout(request, timeoutMs, controller);
    if (!res.ok) throw new Error(`Lyzr request failed with HTTP ${res.status}`);

    const payload = (await res.json()) as { response?: unknown };
    if (payload?.response === undefined || payload.response === null) {
      throw new Error("Lyzr replied without a response");
    }

    const parsed = schema.safeParse(unwrapLyzrJson(payload.response));
    if (!parsed.success) {
      throw new Error(`Lyzr output failed validation: ${parsed.error.message}`);
    }

    const result: LyzrJsonResult<T> = {
      data: parsed.data,
      fallback: false,
      latencyMs: latencyMs(),
    };
    // Invariant: a fallback is never cached. Only a real, usable answer is.
    if (key) setCached(key, result);
    return result;
  } catch (err) {
    const timedOut =
      controller.signal.aborted || (err instanceof Error && err.name === "AbortError");
    const message = timedOut
      ? `Lyzr timed out after ${timeoutMs}ms`
      : err instanceof Error
        ? err.message
        : String(err);
    return { data: null, fallback: true, error: message, latencyMs: latencyMs() };
  }
}

/** The Fair-Wastage contract on top of the shared seam: `{ explanation }`. */
export async function callLyzrAgent(
  prompt: string,
  timeoutMs = 8000,
  cacheKey?: string,
  agentIdEnvVar = DEFAULT_LYZR_AGENT_ENV
): Promise<LyzrResult> {
  return callLyzrJson(prompt, ExplanationSchema, timeoutMs, cacheKey, agentIdEnvVar);
}
