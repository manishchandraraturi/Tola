import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import KarigarView from "@/components/tola/karigar-view";
import type { SlipRow, StateResponse } from "@/components/tola/types";

function makeSlip(id: string, num: number, job: string, status: SlipRow["status"]): SlipRow {
  return {
    id,
    number: num,
    weightGrams: 15,
    purity: "22K",
    job,
    isWedding: false,
    dueDate: "2026-12-20T09:00:00.000Z",
    wastageAgreedPct: 3,
    status,
    source: "typed",
    pieceWeightGrams: null,
    scrapWeightGrams: null,
    wastageActualPct: null,
    fairFlag: null,
    disputed: false,
    disputeNote: null,
    disputeOpenedBy: null,
    wastageProposedPct: null,
    wastageProposalStatus: null,
    wastageProposalNote: null,
    jewellerApproved: true,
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
  };
}

function makeState(slips: SlipRow[]): StateResponse {
  return {
    jeweller: { name: "Shree Jewellers", city: "Bengaluru", rate: 380 },
    plan: { cap: 20, proposedRupees: 499, label: "Free" },
    benchmarks: [],
    karigars: [
      {
        id: "k1",
        name: "Ravi Kumar",
        phone: "+91 90000 11111",
        speciality: "Bangles",
        city: "Bengaluru",
        upiId: "ravi@upi",
        passportEnabled: false,
        goldBalance: 30,
        openSlips: slips.length,
      },
    ],
    slips,
    ledger: [],
    stats: {
      goldOut: 30,
      openSlips: slips.length,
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
    agentRuns: [],
    notifications: [],
  };
}

describe("KarigarView (P13-05)", () => {
  it("renders Hello, Gold in my hand with bar_s, at most 2 waiting cards, and 4-tab bottom bar", () => {
    const slips = [
      makeSlip("s1", 101, "Necklace", "ISSUED"),
      makeSlip("s2", 102, "Bangle", "RETURNED"),
      makeSlip("s3", 103, "Ring", "ISSUED"),
    ];
    const html = renderToStaticMarkup(
      React.createElement(KarigarView, {
        state: makeState(slips),
        onRefresh: () => {},
        onBack: () => {},
        onLogout: () => {},
      })
    );

    expect(html).toContain("Hello, Ravi Kumar");
    expect(html).toContain("Gold in my hand");
    expect(html).toContain("/doodles/bar_s.png");
    expect(html).toContain("30.0 g");
    expect(html).toContain("Waiting for me");
    expect(html).toContain("Necklace");
    expect(html).toContain("Bangle");
    // At most 2 cards in Waiting for me
    expect(html).not.toContain("Ring");
    expect(html).toContain("Yes, I got this gold");
    expect(html).toContain("Yes, I agree");
    // Bottom bar
    expect(html).toContain("Home");
    expect(html).toContain("Jobs");
    expect(html).toContain("Money");
    expect(html).toContain("Me");
  });
});
