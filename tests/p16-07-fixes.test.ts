import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Agents } from "@/components/tola/dashboard";
import type { StateResponse } from "@/components/tola/types";
import { runWatcher, type Notifier } from "@/lib/notify";

function sampleAgentState(): StateResponse {
  const nowIso = "2026-12-15T09:00:00.000Z";
  return {
    jeweller: { name: "Shree Jewellers", city: "Bengaluru", rate: 380 },
    plan: { cap: 20, proposedRupees: 499, label: "Free" },
    benchmarks: [{ keyword: "Bangle", minPct: 1.5, maxPct: 3.5, avgPct: 2.5, source: "Trade" }],
    karigars: [
      {
        id: "k1",
        name: "Ravi Kumar",
        phone: "+91 90000 11111",
        speciality: "Bangles",
        city: "Bengaluru",
        upiId: "ravi@upi",
        passportEnabled: false,
        goldBalance: 25,
        openSlips: 1,
      },
    ],
    slips: [
      {
        id: "s-ret",
        number: 204,
        weightGrams: 25,
        purity: "22K",
        job: "Bangle set",
        isWedding: false,
        dueDate: nowIso,
        wastageAgreedPct: 3,
        status: "RETURNED",
        source: "typed",
        pieceWeightGrams: 24.3,
        scrapWeightGrams: 0.2,
        wastageActualPct: 2.8,
        fairFlag: "Within normal range",
        disputed: false,
        disputeNote: null,
        disputeOpenedBy: null,
        wastageProposedPct: null,
        wastageProposalStatus: null,
        wastageProposalNote: null,
        jewellerApproved: false,
        karigarApproved: false,
        makingCharges: null,
        paidAt: null,
        payDueAt: null,
        jewellerApprovedAt: null,
        karigarApprovedAt: null,
        settledAt: null,
        createdAt: nowIso,
        customerName: null,
        customerPhone: null,
        publicToken: null,
        karigarId: "k1",
        karigarName: "Ravi Kumar",
        karigarPhone: "+91 90000 11111",
        payment: null,
        photos: [],
      },
    ],
    ledger: [],
    stats: {
      goldOut: 25,
      openSlips: 1,
      dueSoon: 1,
      avgPayDays: 1,
      paidTotal: 0,
      pendingPayments: 0,
      overduePayments: 0,
      disputes: 0,
      disputesThisMonth: 0,
      avgDisputeDays: 0,
      disputeHistory: [],
      disputeTrend: [],
      onTimeDeliveryPct: 100,
      onTimeCount: 1,
      returnedCount: 1,
      paidSample: 0,
      settledCount: 0,
    },
    alerts: [],
    agentRuns: [],
    notifications: [],
  };
}

describe("P16-07 Watcher dedup & Helpers Fair-Wastage cleanup", () => {
  it("consecutive runWatcher calls on the same day never trigger duplicate alertLog.create and keep one row per (slipId, level, day)", async () => {
    const now = new Date("2026-12-15T10:00:00.000Z");
    const dueTomorrow = new Date("2026-12-16T10:00:00.000Z");
    const alertRows = new Map<string, { id: string; slipId: string; level: string; day: string }>();
    const createCalls: Array<{ slipId: string; level: string; day: string }> = [];

    const fakeClient = {
      slip: {
        findMany: vi.fn(async () => [
          {
            id: "slip-1",
            number: 205,
            job: "Bridal Necklace",
            isWedding: true,
            dueDate: dueTomorrow,
            status: "WORKING",
            karigarId: "k1",
            publicToken: null,
            karigar: { id: "k1", name: "Ravi Kumar", phone: "+91 90000 11111" },
          },
        ]),
      },
      alertLog: {
        findUnique: vi.fn(
          async ({
            where,
          }: {
            where: { slipId_level_day: { slipId: string; level: string; day: string } };
          }) => {
            const k = `${where.slipId_level_day.slipId}|${where.slipId_level_day.level}|${where.slipId_level_day.day}`;
            return alertRows.get(k) ?? null;
          }
        ),
        create: vi.fn(
          async ({ data }: { data: { slipId: string; level: string; day: string } }) => {
            const k = `${data.slipId}|${data.level}|${data.day}`;
            if (alertRows.has(k)) {
              throw new Error(`Unique constraint failed on the fields: (slipId,level,day)`);
            }
            const row = { id: `a-${alertRows.size + 1}`, ...data };
            alertRows.set(k, row);
            createCalls.push(data);
            return row;
          }
        ),
      },
    };

    const notifier: Notifier = {
      name: "test-notifier",
      send: vi.fn(async () => ({ ok: true, channel: "WHATSAPP" as const, demo: true })),
    };

    const first = await runWatcher(
      fakeClient as unknown as Parameters<typeof runWatcher>[0],
      notifier,
      now
    );
    const second = await runWatcher(
      fakeClient as unknown as Parameters<typeof runWatcher>[0],
      notifier,
      now
    );

    expect(first.sent).toBe(1);
    expect(first.skipped).toBe(0);
    expect(second.sent).toBe(0);
    expect(second.skipped).toBe(1);
    expect(createCalls).toHaveLength(1);
    expect(alertRows.size).toBe(1);
  });

  it("removes the redundant Fair-Wastage green console box and No actions yet today from Helpers", () => {
    const fairOpenHtml = renderToStaticMarkup(
      React.createElement(Agents, {
        state: sampleAgentState(),
        initialOpen: "fair",
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(fairOpenHtml).not.toContain("Check every pair");
    expect(fairOpenHtml).not.toContain("Fair-wastage: plain, neutral words");
    expect(fairOpenHtml).not.toContain("No actions yet today.");
    expect(fairOpenHtml).toContain("Fair-Wastage");
    expect(fairOpenHtml).toContain("#204 · Bangle set");

    const watcherOpenHtml = renderToStaticMarkup(
      React.createElement(Agents, {
        state: sampleAgentState(),
        initialOpen: "watcher",
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(watcherOpenHtml).not.toContain("No actions yet today.");
  });
});
