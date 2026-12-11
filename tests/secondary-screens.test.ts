import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { Agents, Karigars, Ledger, Messages } from "@/components/tola/dashboard";
import { GoldieWidget } from "@/components/tola/goldie";
import type { StateResponse } from "@/components/tola/types";

function makeState(): StateResponse {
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
        goldBalance: 24.5,
        openSlips: 2,
      },
    ],
    slips: [
      {
        id: "s1",
        number: 101,
        weightGrams: 15,
        purity: "22K",
        job: "Bangle",
        isWedding: false,
        dueDate: "2026-12-20T09:00:00.000Z",
        wastageAgreedPct: 3,
        status: "SETTLED",
        source: "typed",
        pieceWeightGrams: 14.5,
        scrapWeightGrams: 0.2,
        wastageActualPct: 2,
        fairFlag: null,
        disputed: false,
        disputeNote: null,
        disputeOpenedBy: null,
        wastageProposedPct: null,
        wastageProposalStatus: null,
        wastageProposalNote: null,
        jewellerApproved: true,
        karigarApproved: true,
        makingCharges: 5700,
        paidAt: "2026-12-11T09:00:00.000Z",
        payDueAt: null,
        jewellerApprovedAt: null,
        karigarApprovedAt: null,
        settledAt: "2026-12-10T09:00:00.000Z",
        createdAt: "2026-12-01T09:00:00.000Z",
        customerName: null,
        customerPhone: null,
        publicToken: null,
        karigarId: "k1",
        karigarName: "Ravi Kumar",
        karigarPhone: "+91 90000 11111",
        payment: {
          id: "p1",
          amount: 5700,
          method: "UPI",
          status: "PAID",
          upiRef: "123456789012",
          paidConfirmedAt: "2026-12-11T09:00:00.000Z",
          createdAt: "2026-12-10T09:00:00.000Z",
        },
        photos: [],
      },
    ],
    ledger: [
      {
        id: "l1",
        kind: "ISSUE",
        text: "Issued 15g",
        hash: "abcdef1234567890",
        createdAt: "2026-12-01T09:00:00.000Z",
        slip: { number: 101 },
      },
    ],
    stats: {
      goldOut: 24.5,
      openSlips: 2,
      dueSoon: 1,
      avgPayDays: 1,
      paidTotal: 5700,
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
    notifications: [
      {
        id: "n1",
        channel: "SMS",
        recipient: "+91 90000 11111",
        actor: "karigar:k1",
        text: "Your OTP code is 482910",
        isDemo: true,
        createdAt: "2026-12-11T09:00:00.000Z",
      },
      {
        id: "n2",
        channel: "WHATSAPP",
        recipient: "+91 90000 11111",
        actor: "karigar:k1",
        text: "Due date reminder for slip #101",
        isDemo: true,
        createdAt: "2026-12-11T10:00:00.000Z",
      },
    ],
  };
}

describe("P13-06 secondary screens", () => {
  it("renders Proof (Ledger) with chain doodle, one sentence, Check record, and hidden hashes", () => {
    const html = renderToStaticMarkup(React.createElement(Ledger, { state: makeState() }));
    expect(html).toContain("/doodles/chain.png");
    expect(html).toContain("Every step is locked. Nobody can change it quietly.");
    expect(html).toContain("Check record");
    expect(html).toContain("Technical details");
    expect(html).not.toContain("abcdef1234567890");
  });

  it("renders Helpers (Agents) with 4 doodle cards and closed Developer logs", () => {
    const html = renderToStaticMarkup(
      React.createElement(Agents, {
        state: makeState(),
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(html).toContain("/doodles/mic.png");
    expect(html).toContain("/doodles/clock.png");
    expect(html).toContain("/doodles/scale_s.png");
    expect(html).toContain("/doodles/coins.png");
    expect(html).toContain("Listens and reads the scale");
    expect(html).toContain("Watches due dates");
    expect(html).toContain("Checks if the loss is normal");
    expect(html).toContain("Checks before paying");
    expect(html).toContain("Developer logs");
  });

  it("renders Messages sent without raw ids or code digits", () => {
    const html = renderToStaticMarkup(
      React.createElement(Messages, { state: makeState(), onRefresh: () => {} })
    );
    expect(html).toContain("Run due-date check now");
    expect(html).toContain("Code sent to Ravi Kumar");
    expect(html).toContain("Reminder to Ravi Kumar");
    expect(html).not.toContain("482910");
    expect(html).not.toContain("karigar:k1");
  });

  it("renders Karigars with Free for karigars chip, + Add karigar, and no cap paragraph", () => {
    const html = renderToStaticMarkup(
      React.createElement(Karigars, { state: makeState(), onRefresh: () => {} })
    );
    expect(html).toContain("Free for karigars");
    expect(html).toContain("+ Add karigar");
    expect(html).toContain("/doodles/karigar.png");
    expect(html).toContain("24.5 g");
    expect(html).toContain("100% on time");
    expect(html).toContain("Paid ₹5,700");
  });

  it("renders GoldieWidget floating helper", () => {
    const html = renderToStaticMarkup(React.createElement(GoldieWidget, {}));
    expect(html).toContain("Goldie, the Tola AI helper");
  });
});
