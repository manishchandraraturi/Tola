import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Landing from "@/components/tola/landing";
import { Overview } from "@/components/tola/dashboard";
import type { StateResponse } from "@/components/tola/types";

function overviewState(): StateResponse {
  const nowIso = new Date().toISOString();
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
        goldBalance: 60,
        openSlips: 1,
      },
    ],
    slips: [
      {
        id: "s-ret",
        number: 1,
        weightGrams: 20,
        purity: "22K",
        job: "Ring",
        isWedding: false,
        dueDate: nowIso,
        wastageAgreedPct: 3,
        status: "RETURNED",
        source: "typed",
        pieceWeightGrams: 19,
        scrapWeightGrams: 0.4,
        wastageActualPct: 3,
        fairFlag: null,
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
      {
        id: "s-set",
        number: 2,
        weightGrams: 20,
        purity: "22K",
        job: "Bangle",
        isWedding: false,
        dueDate: nowIso,
        wastageAgreedPct: 3,
        status: "SETTLED",
        source: "typed",
        pieceWeightGrams: 19,
        scrapWeightGrams: 0.4,
        wastageActualPct: 3,
        fairFlag: null,
        disputed: false,
        disputeNote: null,
        disputeOpenedBy: null,
        wastageProposedPct: null,
        wastageProposalStatus: null,
        wastageProposalNote: null,
        jewellerApproved: true,
        karigarApproved: true,
        makingCharges: 7600,
        paidAt: nowIso,
        payDueAt: null,
        jewellerApprovedAt: nowIso,
        karigarApprovedAt: nowIso,
        settledAt: nowIso,
        createdAt: nowIso,
        customerName: null,
        customerPhone: null,
        publicToken: null,
        karigarId: "k1",
        karigarName: "Ravi Kumar",
        karigarPhone: "+91 90000 11111",
        payment: {
          id: "p1",
          amount: 7600,
          method: "UPI",
          status: "PAID",
          upiRef: "123456789012",
          paidConfirmedAt: nowIso,
          createdAt: nowIso,
        },
        photos: [],
      },
    ],
    ledger: [],
    stats: {
      goldOut: 60,
      openSlips: 2,
      dueSoon: 1,
      avgPayDays: 1,
      paidTotal: 7600,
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
      paidSample: 1,
      settledCount: 1,
    },
    alerts: [],
    agentRuns: [],
    notifications: [],
  };
}

describe("P16-04b sizing, 6-step landing, and donut legend", () => {
  it("renders 6 numbered steps and the Not digital paper line on Landing", () => {
    const html = renderToStaticMarkup(React.createElement(Landing, { onBack: () => {} }));

    expect(html).toContain("Not digital paper. A record both sides must agree to.");
    for (const num of ["1", "2", "3", "4", "5", "6"]) {
      expect(html).toContain(`>${num}</span>`);
    }
    expect(html).toContain("Give gold");
    expect(html).toContain("Karigar confirms with a code");
    expect(html).toContain("Check the piece");
    expect(html).toContain("Both sign");
    expect(html).toContain("Both agree and pay");
    expect(html).toContain("Karigar gets his record");
  });

  it("renders donut total, three status labels, percentages, and status colours in Overview", () => {
    const html = renderToStaticMarkup(
      React.createElement(Overview, {
        state: overviewState(),
        onSelectSlip: () => {},
        onIssue: () => {},
        onOpenJobs: () => {},
      })
    );

    expect(html).toContain("100g");
    expect(html).toContain("With karigars");
    expect(html).toContain("Back, waiting");
    expect(html).toContain("Paid, done");
    expect(html).toContain("60g · 60%");
    expect(html).toContain("20g · 20%");
    expect(html).toContain("var(--gold)");
    expect(html).toContain("var(--orange-line)");
    expect(html).toContain("var(--green-line)");
  });
});
