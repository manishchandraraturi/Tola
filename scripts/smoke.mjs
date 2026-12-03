#!/usr/bin/env node
// P1-07: black-box auth smoke test. Start the app (`npm run dev` or
// `npm start`), then run `node scripts/smoke.mjs`. Every probe is an anonymous
// request: any 2xx means an endpoint is open, which fails the run.
// Native fetch only — no dependencies to install.

const BASE = process.env.SMOKE_BASE_URL ?? "http://localhost:3000";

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
      console.error(`❌ SECURITY FAILURE: ${probe.path} returned ${res.status}`);
      failed = true;
    } else {
      console.error(
        `❌ SECURITY FAILURE: ${probe.path} returned ${res.status} (expected 401 or 403)`
      );
      failed = true;
    }
  } catch (error) {
    console.error(
      `❌ SECURITY FAILURE: ${probe.path} could not be reached — ${error.message}. Is the app running at ${BASE}?`
    );
    failed = true;
  }
}

if (failed) {
  console.error("❌ SECURITY MATRIX FAILED");
  process.exit(1);
}

console.log("✅ SECURITY MATRIX PASSED");
