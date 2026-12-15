import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Agents } from "@/components/tola/dashboard";
import type { StateResponse } from "@/components/tola/types";

function baseState(): StateResponse {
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
        goldBalance: 20,
        openSlips: 1,
      },
    ],
    slips: [],
    ledger: [],
    stats: {
      goldOut: 20,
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
      onTimeCount: 0,
      returnedCount: 0,
      paidSample: 0,
      settledCount: 0,
    },
    alerts: [],
    agentRuns: [
      {
        id: "r1",
        agent: "Watcher",
        input: "3 slips",
        decision: "2 reminders",
        provider: "rule",
        latencyMs: 12,
        fallback: true,
        createdAt: "2026-12-15T09:00:00.000Z",
      },
    ],
    notifications: [],
  };
}

describe("P16-02 Helpers demo screen", () => {
  it("renders the 4 labelled lines on every card and the How they work together strip", () => {
    const html = renderToStaticMarkup(
      React.createElement(Agents, {
        state: baseState(),
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );

    expect((html.match(/Runs when:/g) ?? []).length).toBe(4);
    expect((html.match(/Looks at:/g) ?? []).length).toBe(4);
    expect((html.match(/Produces:/g) ?? []).length).toBe(4);
    expect((html.match(/Last run:/g) ?? []).length).toBe(4);
    expect(html).toContain("· Rule");

    expect(html).toContain("How they work together");
    expect(html).toContain("Scribe fills the slip");
    expect(html).toContain("Watcher guards the date");
    expect(html).toContain("Fair-wastage checks the return");
    expect(html).toContain("Settler prepares the payment");
    expect(html).toContain("All four work on the same shared record. AI suggests. Both people decide.");
  });

  it("renders Watcher and Fair-wastage empty states when no alerts or returned slips exist", () => {
    const html = renderToStaticMarkup(
      React.createElement(Agents, {
        state: baseState(),
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(html).toContain("All quiet right now.");
    expect(html).toContain("Return a job to see this");
  });

  it("renders Watcher reminders and Fair-wastage latest returned job when present", () => {
    const state = baseState();
    state.alerts = [
      {
        slipNumber: 205,
        job: "Bridal Necklace",
        karigarName: "Ravi Kumar",
        dueDate: "2026-12-17T09:00:00.000Z",
        daysLeft: 2,
        level: "wedding-soon",
        message: "Due in 2 days",
      },
    ];
    state.slips = [
      {
        id: "s-ret",
        number: 204,
        weightGrams: 25,
        purity: "22K",
        job: "Bangle set",
        isWedding: false,
        dueDate: "2026-12-20T09:00:00.000Z",
        wastageAgreedPct: 3,
        status: "RETURNED",
        source: "typed",
        pieceWeightGrams: 24.1,
        scrapWeightGrams: 0.2,
        wastageActualPct: 2.8,
        fairFlag: "Within normal range for Bangle set.",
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
        createdAt: "2026-12-10T09:00:00.000Z",
        customerName: null,
        customerPhone: null,
        publicToken: null,
        karigarId: "k1",
        karigarName: "Ravi Kumar",
        karigarPhone: "+91 90000 11111",
        payment: null,
        photos: [],
      },
    ];

    const html = renderToStaticMarkup(
      React.createElement(Agents, {
        state,
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(html).toContain("Bridal Necklace");
    expect(html).toContain("WEDDING");
    expect(html).toContain("Run due-date check now");
    expect(html).toContain("#204 · Bangle set");
    expect(html).toContain("Normal range: 1.5%–3.5%");
    expect(html).toContain("Within normal range for Bangle set.");
  });

  it("keeps Developer details accordion closed by default", () => {
    const html = renderToStaticMarkup(
      React.createElement(Agents, {
        state: baseState(),
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(html).toContain("Developer details");
    expect(html).not.toContain("AI agents:");
  });
});
