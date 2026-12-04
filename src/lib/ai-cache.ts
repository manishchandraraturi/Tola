// P10-08a: the AI answer cache.
//
// PER-PROCESS ONLY. This is a plain Map in the module's memory: it is not
// shared between server instances and a restart empties it. That is deliberate
// — a cache in front of a paid model should never become a second source of
// truth, and a cold instance simply pays for one more call.
//
// The key mixes in the shop id, so one jeweller's evidence can never be served
// to another, and it hashes the prompt so the map holds no plaintext (the
// prompts carry customer job names).
import crypto from "crypto";

export const DEFAULT_AI_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

type CacheEntry = { result: unknown; expiresAt: number };

const store = new Map<string, CacheEntry>();

/** SHA-256 over `${jewellerId}:${prompt}` — stable within a process, opaque at rest. */
export function cacheKey(jewellerId: string, prompt: string): string {
  return crypto.createHash("sha256").update(`${jewellerId}:${prompt}`).digest("hex");
}

/** The cached value, or null when absent or expired (expired rows are dropped). */
export function getCached<T>(key: string): T | null {
  const hit = store.get(key);
  if (!hit) return null;
  if (hit.expiresAt <= Date.now()) {
    store.delete(key);
    return null;
  }
  return hit.result as T;
}

export function setCached(key: string, result: unknown, ttlMs = DEFAULT_AI_CACHE_TTL_MS): void {
  store.set(key, { result, expiresAt: Date.now() + ttlMs });
}

/** Tests only: a fresh process starts empty, so each test asks for that. */
export function clearCache(): void {
  store.clear();
}

/** Diagnostics for the health/debug surface; not used to decide anything. */
export function cacheSize(): number {
  return store.size;
}
