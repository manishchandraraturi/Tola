#!/usr/bin/env node
// P10-06c: black-box smoke test. Start the app (`npm run dev` or `npm start` on a
// seeded database), then run `node scripts/smoke.mjs`.
//
// Two halves:
//   1. anonymous probes — every one of these must answer 401/403;
//   2. the full two-session lifecycle — a jeweller and a karigar log in, a slip
//      is issued, confirmed by OTP, returned, approved by both sides with OTPs,
//      and the ledger and statement are checked.
//
// Native fetch only — no dependencies. Session cookies are captured by hand.
// Nothing here prints a PIN, a secret or a session cookie value.

const BASE = (process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

// Demo PINs from prisma/seed.js: jeweller 1234; Ravi 1111, Suresh 2222, Meena 3333.
const JEWELLER_PIN = process.env.SMOKE_JEWELLER_PIN ?? "1234";
const KARIGAR_PINS = { Ravi: "1111", Suresh: "2222", Meena: "3333" };
const KARIGAR_PIN_FALLBACK = process.env.SMOKE_KARIGAR_PIN ?? "1111";

// `audit/export` is a GET route; a POST would answer 405 and prove nothing about
// authorisation, so it is probed with the method it actually serves.
const PROBES = [
  { method: "POST", path: "/api/slips" },
  { method: "POST", path: "/api/slips/123/approve" },
  { method: "POST", path: "/api/payments/123/pay" },
  { method: "GET", path: "/api/audit/export" },
  { method: "POST", path: "/api/seed" },
];

let failed = false;

function fail(message) {
  console.error(`❌ ${message}`);
  failed = true;
}

/** Keep only `name=value` from each Set-Cookie header. */
function captureCookies(res, jar) {
  const raw =
    typeof res.headers.getSetCookie === "function"
      ? res.headers.getSetCookie()
      : res.headers.get("set-cookie")
        ? [res.headers.get("set-cookie")]
        : [];
  for (const header of raw) {
    const pair = header.split(";")[0];
    const eq = pair.indexOf("=");
    if (eq > 0) jar.set(pair.slice(0, eq).trim(), pair.slice(eq + 1).trim());
  }
}

async function api(path, { method = "GET", jar, body } = {}) {
  const headers = {
    // A fresh key each call: these are independent actions, not retries.
    "idempotency-key": `smoke-${Date.now()}-${Math.random().toString(36).slice(2)}`,
  };
  if (body !== undefined) headers["content-type"] = "application/json";
  if (jar && jar.size > 0) {
    headers.cookie = [...jar].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body === undefined ? undefined : JSON.stringify(body),
    redirect: "manual",
  });
  if (jar) captureCookies(res, jar);

  const text = await res.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = null;
  }
  return { status: res.status, json, text };
}

function expectOk(result, what) {
  if (result.status >= 200 && result.status < 300) return result.json ?? {};
  const reason = result.json?.error ?? (result.text ?? "").slice(0, 200);
  throw new Error(`${what} → HTTP ${result.status}${reason ? `: ${reason}` : ""}`);
}

// ---- 1. anonymous probes ----------------------------------------------------

for (const probe of PROBES) {
  try {
    const res = await fetch(`${BASE}${probe.path}`, {
      method: probe.method,
      headers: probe.method === "POST" ? { "content-type": "application/json" } : undefined,
      body: probe.method === "POST" ? "{}" : undefined,
      redirect: "manual",
    });

    if (res.status === 401 || res.status === 403) {
      console.log(`✅ ${probe.method} ${probe.path} → ${res.status}`);
    } else if (res.status >= 200 && res.status < 300) {
      fail(`SECURITY FAILURE: ${probe.path} returned ${res.status}`);
    } else {
      fail(`SECURITY FAILURE: ${probe.path} returned ${res.status} (expected 401 or 403)`);
    }
  } catch (error) {
    fail(
      `SECURITY FAILURE: ${probe.path} could not be reached — ${error.message}. Is the app running at ${BASE}?`
    );
  }
}

// ---- 2. full two-session lifecycle -----------------------------------------

async function lifecycle() {
  const jewellerJar = new Map();
  const karigarJar = new Map();

  // -- login as the jeweller
  const shops = expectOk(await api("/api/auth/login"), "shop list");
  const shop = shops.jewellers?.[0];
  if (!shop) {
    throw new Error("no shop to log in as — is the database seeded? (npm run seed)");
  }
  expectOk(
    await api("/api/auth/login", {
      method: "POST",
      jar: jewellerJar,
      body: { role: "jeweller", jewellerId: shop.id, pin: JEWELLER_PIN },
    }),
    `jeweller login (${shop.name})`
  );
  if (jewellerJar.size === 0) throw new Error("jeweller login set no session cookie");
  console.log(`✅ jeweller login — ${shop.name}`);

  // -- pick one of this shop's karigars
  const state = expectOk(await api("/api/state", { jar: jewellerJar }), "state");
  const karigars = state.karigars ?? [];
  if (karigars.length === 0) throw new Error("this shop has no karigars — is the database seeded?");
  const karigar = karigars.find((k) => KARIGAR_PINS[String(k.name).split(" ")[0]]) ?? karigars[0];
  const karigarPin = KARIGAR_PINS[String(karigar.name).split(" ")[0]] ?? KARIGAR_PIN_FALLBACK;

  expectOk(
    await api("/api/auth/login", {
      method: "POST",
      jar: karigarJar,
      body: { role: "karigar", karigarId: karigar.id, pin: karigarPin },
    }),
    `karigar login (${karigar.name})`
  );
  if (karigarJar.size === 0) throw new Error("karigar login set no session cookie");
  console.log(`✅ karigar login — ${karigar.name}`);

  // -- issue a slip
  const created = expectOk(
    await api("/api/slips", {
      method: "POST",
      jar: jewellerJar,
      body: {
        karigarId: karigar.id,
        weightGrams: 10,
        purity: "22K",
        job: "Smoke test ring",
        dueDate: new Date(Date.now() + 3 * 86400000).toISOString(),
        wastageAgreedPct: 3,
      },
    }),
    "issue slip"
  );
  const slip = created.slip;
  if (!slip?.id) throw new Error("issue slip returned no slip id");
  console.log(`✅ slip issued — #${slip.number}`);

  // -- OTP helpers (the code arrives in the demo SMS log)
  async function otpFor(jar, purpose, targetId, label) {
    const requested = await api("/api/otp/request", {
      method: "POST",
      jar,
      body: { purpose, targetId },
    });
    if (requested.status === 429) {
      // Known limitation of this build, not a smoke-script bug: one challenge per
      // actor per 10 minutes, whatever the purpose. A karigar who confirms and
      // then approves the same slip needs two codes, so the second is refused.
      throw new Error(
        `${label} OTP request → HTTP 429. This build allows one OTP per actor per 10 minutes ` +
          "(src/lib/otp.ts), regardless of purpose, so the karigar's confirm + approve pair " +
          "cannot both get a code. Scope that limit by purpose to make the lifecycle runnable."
      );
    }
    const challenge = expectOk(requested, `${label} OTP request`);
    if (!challenge.challengeId) throw new Error(`${label} OTP request returned no challengeId`);

    const notes = expectOk(await api("/api/notifications", { jar }), `${label} notifications`);
    const entry = (notes.entries ?? []).find(
      (n) => typeof n.text === "string" && n.text.includes(purpose)
    );
    const code = entry ? /Tola OTP (\d{6})/.exec(entry.text)?.[1] : undefined;
    if (!code) {
      throw new Error(
        `${label} OTP code not found in the demo SMS log — this script needs a demo-mode server (NEXT_PUBLIC_DEMO=1) with the DEMO_SMS channel`
      );
    }
    return { challengeId: challenge.challengeId, code };
  }

  // -- karigar confirms receipt
  const confirmOtp = await otpFor(karigarJar, "confirm", slip.id, "karigar confirm");
  expectOk(
    await api(`/api/slips/${slip.id}/confirm`, {
      method: "POST",
      jar: karigarJar,
      body: { challengeId: confirmOtp.challengeId, code: confirmOtp.code },
    }),
    "confirm slip"
  );
  console.log("✅ karigar confirmed the slip (OTP)");

  // -- jeweller records the return
  expectOk(
    await api(`/api/slips/${slip.id}/return`, {
      method: "POST",
      jar: jewellerJar,
      body: { pieceWeightGrams: 9, scrapWeightGrams: 0.5 },
    }),
    "return slip"
  );
  console.log("✅ jeweller recorded the return");

  // -- both sides approve (each with its own OTP)
  const jewellerOtp = await otpFor(jewellerJar, "approve", slip.id, "jeweller approve");
  expectOk(
    await api(`/api/slips/${slip.id}/approve`, {
      method: "POST",
      jar: jewellerJar,
      body: { challengeId: jewellerOtp.challengeId, code: jewellerOtp.code },
    }),
    "jeweller approve"
  );
  console.log("✅ jeweller approved (OTP)");

  const karigarOtp = await otpFor(karigarJar, "approve", slip.id, "karigar approve");
  expectOk(
    await api(`/api/slips/${slip.id}/approve`, {
      method: "POST",
      jar: karigarJar,
      body: { challengeId: karigarOtp.challengeId, code: karigarOtp.code },
    }),
    "karigar approve"
  );
  console.log("✅ karigar approved (OTP)");

  // -- the record and the receipt
  const verified = expectOk(await api("/api/ledger/verify", { jar: jewellerJar }), "ledger verify");
  if (verified.ok !== true) throw new Error("ledger verification reported a broken chain");
  console.log("✅ ledger chain verifies");

  const statement = expectOk(
    await api(`/api/slips/${slip.id}/statement`, { jar: jewellerJar }),
    "statement"
  );
  if (!statement.signature) throw new Error("statement carries no signature");
  console.log("✅ statement is signed");
}

try {
  await lifecycle();
} catch (error) {
  fail(`LIFECYCLE FAILED: ${error.message}`);
}

if (failed) {
  console.error("❌ SMOKE FAILED");
  process.exit(1);
}

console.log("✅ SMOKE PASSED");
