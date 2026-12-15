import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { SlipDetail, PaymentPanel } from "@/components/tola/slips";
import { getStepperState } from "@/components/tola/slip-stepper";
import type { SlipRow } from "@/components/tola/types";

function settledSlip(paymentStatus: string | null): SlipRow {
  return {
    id: "s-settled",
    number: 301,
    weightGrams: 20,
    purity: "22K",
    job: "Bangle pair",
    isWedding: false,
    dueDate: "2026-12-25T09:00:00.000Z",
    wastageAgreedPct: 3,
    status: "SETTLED",
    source: "typed",
    pieceWeightGrams: 19.2,
    scrapWeightGrams: 0.4,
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
    makingCharges: 7600,
    paidAt: null,
    payDueAt: "2026-12-26T09:00:00.000Z",
    jewellerApprovedAt: "2026-12-20T09:00:00.000Z",
    karigarApprovedAt: "2026-12-20T09:10:00.000Z",
    settledAt: "2026-12-20T09:10:00.000Z",
    createdAt: "2026-12-15T09:00:00.000Z",
    customerName: null,
    customerPhone: null,
    publicToken: null,
    karigarId: "k1",
    karigarName: "Ravi Kumar",
    karigarPhone: "+91 90000 11111",
    payment: paymentStatus
      ? {
          id: "pay-301",
          amount: 7600,
          method: "UPI",
          status: paymentStatus,
          upiRef: null,
          paidConfirmedAt: null,
          upiLink: "upi://pay?pa=ravi@upi&am=7600",
          createdAt: "2026-12-20T09:10:00.000Z",
        }
      : null,
    photos: [],
  };
}

describe("P16-01 payment flow honesty", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders all three stage labels and the Tola does not move money note", () => {
    const html = renderToStaticMarkup(
      React.createElement(PaymentPanel, {
        slip: settledSlip("PENDING"),
        side: "jeweller",
        onRefresh: () => {},
      })
    );
    expect(html).toContain("Settlement started");
    expect(html).toContain("Payment made");
    expect(html).toContain("Receipt confirmed");
    expect(html).toContain(
      "Tola does not move money. Pay in your UPI app, then save the reference."
    );
  });

  it("renders only ONE UPI link in SlipDetail", () => {
    const html = renderToStaticMarkup(
      React.createElement(SlipDetail, {
        slip: settledSlip("PENDING"),
        onRefresh: () => {},
      })
    );
    const upiMatches = html.match(/href="upi:\/\/pay/g) ?? [];
    expect(upiMatches.length).toBe(1);
    expect(html).toContain("Open UPI app");
  });

  it("shows the demo note only when NEXT_PUBLIC_DEMO=1", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const withDemo = renderToStaticMarkup(
      React.createElement(PaymentPanel, {
        slip: settledSlip("PENDING"),
        side: "jeweller",
        onRefresh: () => {},
      })
    );
    expect(withDemo).toContain(
      "Demo: the UPI payout is simulated. No real money moves."
    );

    vi.stubEnv("NEXT_PUBLIC_DEMO", "0");
    const withoutDemo = renderToStaticMarkup(
      React.createElement(PaymentPanel, {
        slip: settledSlip("PENDING"),
        side: "jeweller",
        onRefresh: () => {},
      })
    );
    expect(withoutDemo).not.toContain(
      "Demo: the UPI payout is simulated. No real money moves."
    );
  });

  it("does not mark Paid complete in SlipStepper before payment status === PAID", () => {
    expect(getStepperState(settledSlip("PENDING"))).toEqual({
      currentIndex: 4,
      captionKey: "stepper.waitPay",
    });
    expect(getStepperState(settledSlip(null))).toEqual({
      currentIndex: 4,
      captionKey: "stepper.waitPay",
    });
    expect(getStepperState(settledSlip("PAID"))).toEqual({
      currentIndex: 5,
      captionKey: null,
    });
  });
});
