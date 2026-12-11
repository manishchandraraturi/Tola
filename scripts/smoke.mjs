#!/usr/bin/env node
// P11-04: black-box smoke test over the whole lifecycle. Start the app on a
// seeded database (`npm start` after `npm run build`), then run
// `node scripts/smoke.mjs`. Pass SMOKE_BASE_URL to point somewhere else.
//
// Four phases:
//   1. preflight — the app answers, and an anonymous read is refused;
//   2. the two-session lifecycle — jeweller and karigar log in, a slip is
//      issued, confirmed by OTP, returned, approved by both, settled;
//   3. money and proof — the jeweller records a UPI reference, the karigar
//      confirms receipt by OTP, the signed receipt verifies;
//   4. the public surfaces — Passport consent (enable → 200, revoke → 404), the
//      refiner link (customer token refused, refiner token accepted, jeweller
//      acknowledges the lot), the customer status link (no money, no phone),
//      and finally the anonymous probes on the real ids this run created.
//
// Native fetch only — no dependencies. Session cookies are captured by hand.
// Nothing here prints a PIN, a secret or a session cookie value.
//
// Needs a demo-mode server (NEXT_PUBLIC_DEMO=1) so the OTP codes are readable
// from the demo SMS log, exactly like the prototype's own screens.

const BASE = (process.env.SMOKE_BASE_URL ?? "http://localhost:3000").replace(/\/+$/, "");

// This script writes real rows: an issued, returned and settled slip plus a
// payment. It is meant for a throwaway or staging database, not the demo.
console.log("WARNING: this smoke test CREATES test slips and a payment in the database it points at.");
console.log("         Run `npm run demo:reset` afterwards to restore the demo story.");

const LOCAL_BASES = ["http://localhost:3000", "http://127.0.0.1:3000"];
if (LOCAL_BASES.includes(BASE) && process.env.SMOKE_ALLOW_LOCAL !== "1") {
  console.error(
    `Refusing to run against ${BASE}: it would add test slips to your demo database.\n` +
      "Set SMOKE_ALLOW_LOCAL=1 (or run `npm run smoke:local`) if you really mean it."
  );
  process.exit(1);
}

// Demo PINs from prisma/seed.js: jeweller 1234; Ravi 1111, Salma 2222, Meena 3333.
const JEWELLER_PIN = process.env.SMOKE_JEWELLER_PIN ?? "1234";
const KARIGAR_PINS = { Ravi: "1111", Salma: "2222", Meena: "3333" };
const KARIGAR_PIN_FALLBACK = process.env.SMOKE_KARIGAR_PIN ?? "1111";

// A 12-digit UPI reference, the shape PayPaymentSchema accepts.
const SMOKE_UPI_REF = "410012345678";

let failed = false;

function fail(message) {
  console.error(`❌ ${message}`);
  failed = true;
}

function pass(message) {
  console.log(`✅ ${message}`);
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

function expectStatus(result, allowed, what) {
  if (allowed.includes(result.status)) return result.json ?? {};
  const reason = result.json?.error ?? (result.text ?? "").slice(0, 120);
  throw new Error(
    `${what} → HTTP ${result.status} (expected ${allowed.join(" or ")})${reason ? `: ${reason}` : ""}`
  );
}

// ---- 1. preflight -----------------------------------------------------------

async function preflight() {
  const state = await api("/api/state");
  if (state.status === 401 || state.status === 403) {
    pass(`preflight — GET /api/state → ${state.status} to an anonymous caller`);
  } else {
    throw new Error(
      `preflight → GET /api/state returned ${state.status} (expected 401 or 403). Is the app running at ${BASE}?`
    );
  }
}

// ---- 2..4. the lifecycle ----------------------------------------------------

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
      // One challenge per (actor, purpose, target) per 10 minutes (src/lib/otp.ts),
      // so a repeat run against the same slip needs a fresh slip or a wait.
      throw new Error(
        `${label} OTP request → HTTP 429. Wait ten minutes, or run the smoke test against a fresh slip.`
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
  const settled = expectOk(
    await api(`/api/slips/${slip.id}/approve`, {
      method: "POST",
      jar: karigarJar,
      body: { challengeId: karigarOtp.challengeId, code: karigarOtp.code },
    }),
    "karigar approve"
  );
  console.log("✅ karigar approved (OTP)");
  if (settled.settled !== true) throw new Error("both approvals did not settle the slip");

  // -- the record and the statement
  const verified = expectOk(await api("/api/ledger/verify", { jar: jewellerJar }), "ledger verify");
  if (verified.ok !== true) throw new Error("ledger verification reported a broken chain");
  console.log("✅ ledger chain verifies");

  const statement = expectOk(
    await api(`/api/slips/${slip.id}/statement`, { jar: jewellerJar }),
    "statement"
  );
  if (!statement.signature) throw new Error("statement carries no signature");
  console.log("✅ statement is signed");

  // -- re-read state to get the ids and tokens the settlement created
  const afterSettle = expectOk(await api("/api/state", { jar: jewellerJar }), "state after settle");
  const freshSlip = (afterSettle.slips ?? []).find((s) => s.id === slip.id);
  if (!freshSlip) throw new Error("settled slip is missing from /api/state");
  const payment = freshSlip.payment;
  if (!payment?.id) throw new Error("settlement created no payment row");
  if (!freshSlip.publicToken) throw new Error("slip has no customer (public) token");
  if (!freshSlip.refinerToken) throw new Error("slip has no refiner token");
  console.log(`✅ settlement opened a payment — Rs ${payment.amount}, status ${payment.status}`);

  // -- 3. money: jeweller records the UPI reference, karigar confirms by OTP
  const paid = expectOk(
    await api(`/api/payments/${payment.id}/pay`, {
      method: "POST",
      jar: jewellerJar,
      body: { upiRef: SMOKE_UPI_REF },
    }),
    "record UPI reference"
  );
  const paidState = paid.payment?.status;
  if (paidState !== "PENDING_CONFIRMATION") {
    throw new Error(`record UPI reference left the payment in ${paidState}, expected PENDING_CONFIRMATION`);
  }
  console.log("✅ jeweller recorded the UPI reference");

  const paymentOtp = expectOk(
    await api(`/api/payments/${payment.id}/confirm`, {
      method: "POST",
      jar: karigarJar,
      body: {},
    }),
    "payment OTP request"
  );
  if (!paymentOtp.challengeId) throw new Error("payment confirm returned no challengeId");
  const paymentCode = paymentOtp.demoCode;
  if (!paymentCode) {
    throw new Error(
      "payment confirm returned no demoCode — this script needs a demo-mode server (NEXT_PUBLIC_DEMO=1)"
    );
  }
  console.log("✅ karigar requested the payment OTP");

  const confirmedPayment = expectOk(
    await api(`/api/payments/${payment.id}/confirm`, {
      method: "POST",
      jar: karigarJar,
      body: { challengeId: paymentOtp.challengeId, code: paymentCode },
    }),
    "confirm payment receipt"
  );
  if (confirmedPayment.paid !== true) throw new Error("payment confirmation did not report paid");
  console.log("✅ karigar confirmed the money arrived (OTP)");

  // -- signed receipt seals the ledger head
  const receipt = expectOk(
    await api(`/api/slips/${slip.id}/receipt`, { jar: jewellerJar }),
    "signed receipt"
  );
  if (receipt.verified !== true) {
    throw new Error(`receipt did not verify (verified=${String(receipt.verified)})`);
  }
  if (!receipt.signature) throw new Error("receipt carries no signature");
  console.log(`✅ signed receipt verifies — head seq ${receipt.receipt?.headSeq ?? "GENESIS"}`);

  // -- 4. passport: the raw id is never a lookup key
  const byId = await api(`/passport/${karigar.id}`);
  // Next.js 16 serves the not-found boundary with HTTP 200 on this dynamic
  // route (see P11-04b report); the id is still never a lookup key, so the
  // body must be the 404 page and must not leak passport data.
  const byIdClosed =
    byId.status === 404 ||
    (byId.status === 200 &&
      byId.text.includes("404 — Page not found") &&
      !byId.text.includes("Karigar Passport") &&
      !byId.text.includes(karigar.name));
  if (!byIdClosed) {
    throw new Error(`GET /passport/<karigarId> → HTTP ${byId.status} (expected the 404 page)`);
  }
  pass(`passport closed — GET /passport/<karigarId> → ${byId.status} (the id is not a lookup key)`);

  // The toggle is a switch, so a failed earlier run can leave it on. Normalise
  // first, or the "enable" step would silently revoke instead.
  if (karigar.passportEnabled) {
    const normalised = expectOk(
      await api("/api/karigar/passport/toggle", { method: "POST", jar: karigarJar, body: {} }),
      "passport normalise"
    );
    if (normalised.passportEnabled !== false) {
      throw new Error("could not reset the passport to off before enabling it");
    }
    pass("passport was left on by an earlier run — reset to off first");
  }

  const enabled = expectOk(
    await api("/api/karigar/passport/toggle", { method: "POST", jar: karigarJar, body: {} }),
    "passport enable"
  );
  if (enabled.passportEnabled !== true) throw new Error("passport toggle did not enable the passport");
  if (!enabled.passportToken) throw new Error("passport toggle returned no token");
  pass("karigar enabled the passport (consent)");

  const publicPassport = await api(`/passport/${enabled.passportToken}`);
  if (publicPassport.status !== 200) {
    throw new Error(`GET /passport/<token> → HTTP ${publicPassport.status} (expected 200 while enabled)`);
  }
  pass("passport opens with the consent token — 200");

  const revoked = expectOk(
    await api("/api/karigar/passport/toggle", { method: "POST", jar: karigarJar, body: {} }),
    "passport revoke"
  );
  if (revoked.passportEnabled !== false) throw new Error("passport toggle did not revoke the passport");

  const afterRevoke = await api(`/passport/${enabled.passportToken}`);
  const revokedClosed =
    afterRevoke.status === 404 ||
    (afterRevoke.status === 200 &&
      afterRevoke.text.includes("404 — Page not found") &&
      !afterRevoke.text.includes("Karigar Passport") &&
      !afterRevoke.text.includes(karigar.name));
  if (!revokedClosed) {
    throw new Error(`GET /passport/<token> after revoke → HTTP ${afterRevoke.status} (expected the 404 page)`);
  }
  pass(`karigar revoked the passport — the same link is now ${afterRevoke.status} (404 page)`);

  // -- 4b. refiner: the customer token must not work as a refiner link
  const customerTokenAttempt = await api("/api/refiner", {
    method: "POST",
    body: { token: freshSlip.publicToken, recoveredG: 0.2 },
  });
  if (customerTokenAttempt.status >= 200 && customerTokenAttempt.status < 300) {
    fail("SECURITY FAILURE: the customer status token was accepted as a refiner token");
  } else if ([401, 403, 404].includes(customerTokenAttempt.status)) {
    // The route answers 404 here: an unknown refiner token is deliberately
    // indistinguishable from a revoked one, so the customer link reveals nothing.
    pass(
      `customer token refused by /api/refiner → ${customerTokenAttempt.status}` +
        (customerTokenAttempt.status === 404 ? " (unknown token, not 403 — by design)" : "")
    );
  } else {
    fail(
      `SECURITY FAILURE: customer token on /api/refiner returned ${customerTokenAttempt.status} (expected 401, 403 or 404)`
    );
  }

  const lotResult = expectOk(
    await api("/api/refiner", {
      method: "POST",
      body: { token: freshSlip.refinerToken, recoveredG: 0.2 },
    }),
    "refiner lot"
  );
  if (lotResult.ok !== true || !lotResult.lot?.id) throw new Error("refiner lot returned no lot id");
  pass(`refiner logged a 0.2 g lot — ${lotResult.lot.status}`);

  const scrapOtp = await otpFor(jewellerJar, "acknowledge-scrap", slip.id, "scrap acknowledge");
  const acknowledged = expectOk(
    await api(`/api/slips/${slip.id}/acknowledge-scrap`, {
      method: "POST",
      jar: jewellerJar,
      body: { challengeId: scrapOtp.challengeId, code: scrapOtp.code, lotId: lotResult.lot.id },
    }),
    "acknowledge scrap lot"
  );
  if (acknowledged.lot?.status !== "ACKNOWLEDGED") {
    throw new Error(`scrap lot stayed ${acknowledged.lot?.status}, expected ACKNOWLEDGED`);
  }
  pass("jeweller acknowledged the scrap lot (OTP)");

  // -- 4c. customer status: progress only, never money or phone numbers
  const status = expectOk(
    await api(`/api/status/${freshSlip.publicToken}`),
    "customer status"
  );
  if (status.number !== slip.number) throw new Error("customer status is for a different slip");
  const statusText = JSON.stringify(status);
  const forbiddenKeys = ["phone", "customerPhone", "karigarPhone", "amount", "makingCharges", "upiId", "upiRef", "upiLink"];
  const leakedKeys = forbiddenKeys.filter((key) => Object.prototype.hasOwnProperty.call(status, key));
  if (leakedKeys.length > 0) {
    throw new Error(`customer status leaks fields: ${leakedKeys.join(", ")}`);
  }
  const leaks = [
    ["a rupee sign", /₹/.test(statusText)],
    ["a rupee amount", /Rs\s?\d/.test(statusText)],
    ["a phone prefix", /\+91/.test(statusText)],
    ["a 10-digit number", /\d{10}/.test(statusText)],
  ].filter(([, hit]) => hit);
  if (leaks.length > 0) {
    throw new Error(`customer status carries ${leaks.map(([label]) => label).join(" and ")}`);
  }
  pass("customer status link answers with progress only — no phone, no rupees");

  // -- 4d. anonymous probes, on the real ids this run created
  const probes = [
    { method: "POST", path: "/api/slips" },
    { method: "POST", path: `/api/slips/${slip.id}/approve` },
    { method: "POST", path: `/api/payments/${payment.id}/pay` },
    { method: "GET", path: `/api/slips/${slip.id}/receipt` },
    { method: "POST", path: "/api/agents/settler" },
    // GET is the cron entry point; without the bearer it must refuse.
    { method: "GET", path: "/api/agents/watcher/run" },
    { method: "GET", path: "/api/audit/export" },
    { method: "POST", path: "/api/seed" },
  ];
  for (const probe of probes) {
    let res;
    try {
      res = await fetch(`${BASE}${probe.path}`, {
        method: probe.method,
        headers: probe.method === "POST" ? { "content-type": "application/json" } : undefined,
        body: probe.method === "POST" ? "{}" : undefined,
        redirect: "manual",
      });
    } catch (error) {
      fail(`SECURITY FAILURE: ${probe.path} could not be reached — ${error.message}`);
      continue;
    }
    if (res.status === 401 || res.status === 403) {
      pass(`anonymous ${probe.method} ${probe.path} → ${res.status}`);
    } else if (res.status >= 200 && res.status < 300) {
      fail(`SECURITY FAILURE: ${probe.path} returned ${res.status} to an anonymous caller`);
    } else {
      fail(`SECURITY FAILURE: ${probe.path} returned ${res.status} (expected 401 or 403)`);
    }
  }
}

try {
  await preflight();
  await lifecycle();
} catch (error) {
  fail(`LIFECYCLE FAILED: ${error.message}`);
}

if (failed) {
  console.error("❌ SMOKE FAILED");
  process.exit(1);
}

console.log("✅ SMOKE PASSED");
