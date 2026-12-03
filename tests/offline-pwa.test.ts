// P11 tests: the offline PWA and replay-safe writes. The service worker's own
// cachePolicy function is loaded from public/sw.js into a sandbox, so the test
// exercises the shipped policy rather than a copy of it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import vm from "node:vm";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { PrismaClient } from "@prisma/client";
import { OFFLINE_LIVE } from "@/lib/config";
import { buildQueuedAction, newIdempotencyKey } from "@/lib/offline";

// P9-09: the screens ask this hook whether a signature can reach the server.
// Each test pins the answer, then renders the real components and reads the
// markup — no browser needed.
const onlineState = vi.hoisted(() => ({ online: true }));
vi.mock("@/lib/offline", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/offline")>();
  return { ...actual, useOnlineStatus: () => onlineState.online };
});

import { PaymentPanel, SlipDetail } from "@/components/tola/slips";
import KarigarView from "@/components/tola/karigar-view";
import type { SlipRow, StateResponse } from "@/components/tola/types";
import {
  beginIdempotency,
  idempotencyKeyFrom,
  releaseIdempotency,
  saveIdempotencyResponse,
} from "@/app/api/idempotency";

type Policy = {
  handle: boolean;
  strategy?: string;
  cache?: string;
  reason?: string;
};

function loadServiceWorker() {
  const source = fs.readFileSync(path.join(process.cwd(), "public", "sw.js"), "utf8");
  const listeners: Record<string, Array<() => void>> = {};
  const self = {
    addEventListener(type: string, fn: () => void) {
      (listeners[type] ??= []).push(fn);
    },
    location: { origin: "http://localhost:3000" },
    skipWaiting: async () => undefined,
    clients: { claim: async () => undefined },
  };
  const cache = {
    addAll: async () => undefined,
    put: async () => undefined,
    match: async () => undefined,
  };

  vm.runInNewContext(source, {
    self,
    caches: {
      open: async () => cache,
      keys: async () => ["tola-shell-v1"],
      delete: async () => true,
      match: async () => undefined,
    },
    fetch: async () => new Response("ok"),
    Response,
    URL,
    Promise,
  });

  const policy = (
    self as unknown as {
      __TOLA_CACHE_POLICY__: (method: string, pathname: string) => Policy;
    }
  ).__TOLA_CACHE_POLICY__;

  return { policy, listeners };
}

describe("web manifest and feature flag", () => {
  it("ships a standalone manifest with the Tola start URL and colours", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "public", "manifest.json"), "utf8")
    ) as {
      name: string;
      short_name: string;
      start_url: string;
      display: string;
      theme_color: string;
      background_color: string;
      icons: Array<{ src: string; sizes: string; type: string }>;
    };

    expect(manifest.name).toContain("Tola");
    expect(manifest.short_name).toBe("Tola");
    expect(manifest.start_url).toBe("/");
    expect(manifest.display).toBe("standalone");
    expect(manifest.theme_color).toBe("#FBF3E2");
    expect(manifest.background_color).toBe("#FBF3E2");
    expect(manifest.icons.map((icon) => icon.sizes)).toEqual(
      expect.arrayContaining(["192x192", "512x512"])
    );
  });

  it("has real PNG icon files for every manifest icon", () => {
    const manifest = JSON.parse(
      fs.readFileSync(path.join(process.cwd(), "public", "manifest.json"), "utf8")
    ) as { icons: Array<{ src: string }> };

    for (const icon of new Set(manifest.icons.map((entry) => entry.src))) {
      const file = path.join(process.cwd(), "public", icon.replace(/^\//, ""));
      expect(fs.existsSync(file)).toBe(true);
      expect(fs.statSync(file).size).toBeGreaterThan(0);
      expect(fs.readFileSync(file).subarray(1, 4).toString("ascii")).toBe("PNG");
    }
  });

  it("turns the offline feature flag on for the demo build", () => {
    expect(OFFLINE_LIVE).toBe(true);
  });
});

describe("service worker caching policy", () => {
  const { policy, listeners } = loadServiceWorker();

  it("uses network-first with a cached fallback for /api/state", () => {
    expect(policy("GET", "/api/state")).toMatchObject({
      handle: true,
      strategy: "network-first",
    });
    expect(policy("GET", "/api/state").cache).toBeTruthy();
  });

  it("never handles POST, PATCH, PUT or DELETE", () => {
    for (const method of ["POST", "PATCH", "PUT", "DELETE"]) {
      expect(policy(method, "/api/slips").handle).toBe(false);
    }
  });

  it("never caches auth or OTP routes", () => {
    expect(policy("GET", "/api/auth/session").handle).toBe(false);
    expect(policy("GET", "/api/auth/session").reason).toBe("auth");
    expect(policy("GET", "/api/otp/challenge").handle).toBe(false);
    expect(policy("GET", "/api/otp/challenge").reason).toBe("otp");
  });

  it("leaves every other API route to the network", () => {
    expect(policy("GET", "/api/slips").handle).toBe(false);
    expect(policy("GET", "/api/payments/123").handle).toBe(false);
  });

  it("serves the app shell cache-first but navigations network-first", () => {
    expect(policy("GET", "/manifest.json")).toMatchObject({
      handle: true,
      strategy: "cache-first",
    });
    expect(policy("GET", "/icon-192.png")).toMatchObject({ strategy: "cache-first" });
    expect(policy("GET", "/")).toMatchObject({
      handle: true,
      strategy: "network-first",
    });
  });

  it("registers install, activate and fetch handlers", () => {
    expect(listeners.install).toHaveLength(1);
    expect(listeners.activate).toHaveLength(1);
    expect(listeners.fetch).toHaveLength(1);
  });
});

describe("offline queue payloads", () => {
  it("builds a POST action with a JSON body and its own idempotency key", () => {
    const action = buildQueuedAction({
      url: "/api/slips",
      body: { karigarId: "k1", weightGrams: 25.4 },
      label: "Issue gold — necklace",
      key: "key-12345678",
      now: 1700000000000,
    });

    expect(action.method).toBe("POST");
    expect(action.url).toBe("/api/slips");
    expect(JSON.parse(action.body as string)).toEqual({
      karigarId: "k1",
      weightGrams: 25.4,
    });
    expect(action.idempotencyKey).toBe("key-12345678");
    expect(action.createdAt).toBe(1700000000000);
    expect(action.id).not.toBe(action.idempotencyKey);
  });

  it("generates unique keys that fit the server's accepted format", () => {
    const keys = new Set(Array.from({ length: 200 }, () => newIdempotencyKey()));
    expect(keys.size).toBe(200);
    for (const key of keys) {
      expect(key.length).toBeGreaterThanOrEqual(8);
      expect(key).toMatch(/^[A-Za-z0-9._:-]+$/);
    }
  });
});

// ---- server idempotency ------------------------------------------------------

describe("server idempotency", () => {
  let dir = "";
  let client: PrismaClient;

  beforeAll(async () => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), "tola-offline-"));
    const url = `file:${path.join(dir, "offline.db").replace(/\\/g, "/")}`;
    execFileSync(
      process.execPath,
      ["node_modules/prisma/build/index.js", "db", "push", "--skip-generate", "--accept-data-loss"],
      { cwd: process.cwd(), env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" }
    );
    client = new PrismaClient({ datasources: { db: { url } } });
  }, 120_000);

  beforeEach(async () => {
    await client.idempotencyKey.deleteMany({});
  });

  afterAll(async () => {
    await client?.$disconnect();
    if (dir) fs.rmSync(dir, { recursive: true, force: true });
  });

  function request(key?: string) {
    return new Request("http://localhost:3000/api/slips", {
      method: "POST",
      headers: key ? { "Idempotency-Key": key } : undefined,
    });
  }

  it("replays the stored response instead of running the action twice", async () => {
    const key = "idem-replay-0001";
    const first = await beginIdempotency(request(key), client);
    expect(first.state).toBe("proceed");

    const stored = { slip: { number: 216, source: "typed" } };
    await saveIdempotencyResponse(key, 200, stored, client);

    const replay = await beginIdempotency(request(key), client);
    expect(replay.state).toBe("replay");
    if (replay.state === "replay") {
      expect(replay.status).toBe(200);
      expect(replay.body).toEqual(stored);
    }
    expect(await client.idempotencyKey.count()).toBe(1);
  });

  it("replays a stored validation error too", async () => {
    const key = "idem-replay-0002";
    await beginIdempotency(request(key), client);
    await saveIdempotencyResponse(key, 400, { error: "Fill every field." }, client);

    const replay = await beginIdempotency(request(key), client);
    expect(replay).toMatchObject({
      state: "replay",
      status: 400,
      body: { error: "Fill every field." },
    });
  });

  it("reports in_progress while the first request still holds the key", async () => {
    const key = "idem-locked-0003";
    await beginIdempotency(request(key), client);
    const second = await beginIdempotency(request(key), client);
    expect(second.state).toBe("in_progress");
  });

  it("releases a failed action so a retry can proceed", async () => {
    const key = "idem-release-0004";
    await beginIdempotency(request(key), client);
    await releaseIdempotency(key, client);
    expect((await beginIdempotency(request(key), client)).state).toBe("proceed");
  });

  it("proceeds without a key and stores nothing", async () => {
    const result = await beginIdempotency(request(), client);
    expect(result).toEqual({ state: "proceed", key: null });
    await saveIdempotencyResponse(null, 200, { ok: true }, client);
    expect(await client.idempotencyKey.count()).toBe(0);
  });

  it("ignores malformed keys and keeps different keys independent", async () => {
    expect(idempotencyKeyFrom(request("short"))).toBeNull();
    expect(idempotencyKeyFrom(request("bad key with spaces"))).toBeNull();
    expect(idempotencyKeyFrom(request("good-key-12345"))).toBe("good-key-12345");

    await beginIdempotency(request("idem-a-00000001"), client);
    await beginIdempotency(request("idem-b-00000002"), client);
    await saveIdempotencyResponse("idem-a-00000001", 200, { slip: 1 }, client);
    await saveIdempotencyResponse("idem-b-00000002", 200, { slip: 2 }, client);

    const a = await beginIdempotency(request("idem-a-00000001"), client);
    const b = await beginIdempotency(request("idem-b-00000002"), client);
    expect(a.state === "replay" && a.body).toEqual({ slip: 1 });
    expect(b.state === "replay" && b.body).toEqual({ slip: 2 });
  });
});

// ---- P9-09: the offline signature gate --------------------------------------
//
// A signature is never queued: approve, confirm and pay need the server. These
// tests render the real screens with the network hook pinned to offline and
// read the markup, so a regression that re-enables a button fails loudly.

describe("offline signature gate", () => {
  const OFFLINE_MESSAGE = "Internet required for signatures.";

  afterEach(() => {
    onlineState.online = true;
  });

  function returnedSlip(overrides: Partial<SlipRow> = {}): SlipRow {
    return {
      id: "slip-215",
      number: 215,
      weightGrams: 25.4,
      purity: "22K",
      job: "Bangle set",
      isWedding: false,
      dueDate: "2026-12-08T09:00:00.000Z",
      wastageAgreedPct: 3,
      status: "RETURNED",
      source: "typed",
      pieceWeightGrams: 24.1,
      scrapWeightGrams: 0.3,
      wastageActualPct: 3.94,
      fairFlag: null,
      disputed: false,
      disputeNote: null,
      disputeOpenedBy: null,
      wastageProposedPct: null,
      wastageProposalStatus: null,
      wastageProposalNote: null,
      jewellerApproved: false,
      karigarApproved: false,
      makingCharges: 9652,
      paidAt: null,
      payDueAt: null,
      jewellerApprovedAt: null,
      karigarApprovedAt: null,
      settledAt: null,
      createdAt: "2026-11-20T09:00:00.000Z",
      customerName: null,
      customerPhone: null,
      publicToken: null,
      refinerToken: null,
      karigarId: "ravi",
      karigarName: "Ravi Kumar",
      karigarPhone: "+919000000000",
      payment: null,
      photos: [],
      ...overrides,
    };
  }

  function karigarState(slips: SlipRow[]): StateResponse {
    return {
      jeweller: { name: "Sri Lakshmi Jewellers", city: "Bengaluru", rate: 7200 },
      plan: { cap: 40000, proposedRupees: 0, label: "Demo plan" },
      benchmarks: [],
      karigars: [
        {
          id: "ravi",
          name: "Ravi Kumar",
          phone: "+919000000000",
          speciality: "Necklaces",
          city: "Bengaluru",
          upiId: "ravi@upi",
          passportEnabled: false,
          goldBalance: 25.4,
          openSlips: 1,
        },
      ],
      slips,
      ledger: [],
      stats: {
        goldOut: 25.4,
        openSlips: 1,
        dueSoon: 0,
        avgPayDays: 0,
        paidTotal: 0,
        pendingPayments: 0,
        overduePayments: 0,
        disputes: 0,
        disputesThisMonth: 0,
        avgDisputeDays: 0,
        disputeHistory: [],
        disputeTrend: [],
        onTimeDeliveryPct: 100,
        onTimeCount: 0,
        returnedCount: 1,
        paidSample: 0,
        settledCount: 0,
      },
      alerts: [],
      agentRuns: [],
      notifications: [],
    };
  }

  function render(element: React.ReactElement): string {
    return renderToStaticMarkup(element);
  }

  function labelledButton(html: string, label: string): string {
    for (const match of html.matchAll(/<button[^>]*>[\s\S]*?<\/button>/g)) {
      if (match[0].includes(label)) return match[0];
    }
    throw new Error(`No button labelled "${label}" in the markup`);
  }

  function disabledButtons(html: string): number {
    return (html.match(/<button[^>]*\sdisabled=""/g) ?? []).length;
  }

  function section(html: string, from: string, to: string): string {
    const start = html.indexOf(from);
    if (start < 0) throw new Error(`Markup has no "${from}" section`);
    const end = html.indexOf(to, start);
    if (end < 0) throw new Error(`Markup has no "${to}" marker after "${from}"`);
    return html.slice(start, end);
  }

  it("disables the approve taps and says why when the phone is offline", () => {
    onlineState.online = false;
    const offline = render(
      React.createElement(SlipDetail, { slip: returnedSlip(), onRefresh: () => {} })
    );
    onlineState.online = true;
    const online = render(
      React.createElement(SlipDetail, { slip: returnedSlip(), onRefresh: () => {} })
    );

    expect(offline).toContain(OFFLINE_MESSAGE);
    expect(online).not.toContain(OFFLINE_MESSAGE);

    // The approval taps live in the Step 4 settlement box; the slip card above
    // it carries its own approval stamps, so look only inside that section.
    const offlineApprovals = section(offline, "Step 4", "Run Settler");
    const onlineApprovals = section(online, "Step 4", "Run Settler");

    expect(labelledButton(offlineApprovals, "Jeweller")).toContain('disabled=""');
    expect(labelledButton(offlineApprovals, "Ravi Kumar")).toContain('disabled=""');
    expect(labelledButton(onlineApprovals, "Jeweller")).not.toContain('disabled=""');
    expect(labelledButton(onlineApprovals, "Ravi Kumar")).not.toContain('disabled=""');
    expect(disabledButtons(offline)).toBeGreaterThan(disabledButtons(online));
  });

  it("locks the karigar's receipt confirmation while offline", () => {
    const slip = returnedSlip({
      payment: {
        id: "pay-1",
        amount: 9652,
        method: "UPI",
        status: "PENDING",
        upiRef: "123456789012",
        paidConfirmedAt: null,
        upiLink: "upi://pay?pa=tola@upi",
        createdAt: "2026-11-20T09:00:00.000Z",
      },
    });

    onlineState.online = false;
    const offline = render(
      React.createElement(PaymentPanel, { slip, side: "karigar", onRefresh: () => {} })
    );
    onlineState.online = true;
    const online = render(
      React.createElement(PaymentPanel, { slip, side: "karigar", onRefresh: () => {} })
    );

    expect(offline).toContain(OFFLINE_MESSAGE);
    expect(labelledButton(offline, "I received it")).toContain('disabled=""');
    expect(labelledButton(online, "I received it")).not.toContain('disabled=""');
  });

  it("keeps the karigar's own confirm and approve taps disabled in the phone view", () => {
    onlineState.online = false;
    const html = render(
      React.createElement(KarigarView, {
        state: karigarState([returnedSlip()]),
        onRefresh: () => {},
        onBack: () => {},
        onLogout: () => {},
      })
    );

    expect(html).toContain(OFFLINE_MESSAGE);
    expect(labelledButton(html, "Approve")).toContain('disabled=""');
  });
});
