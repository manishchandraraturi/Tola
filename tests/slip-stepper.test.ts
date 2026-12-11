import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { getStepperState, SlipStepper, WastageMeter } from "@/components/tola/slip-stepper";

function html(el: React.ReactElement) {
  return renderToStaticMarkup(el);
}

describe("SlipStepper & WastageMeter (P13-03)", () => {
  it("maps each slip status to the right step and 3-word caption", () => {
    expect(
      getStepperState({
        status: "ISSUED",
        wastageProposalStatus: null,
        jewellerApproved: true,
        karigarApproved: false,
        payment: null,
      })
    ).toEqual({ currentIndex: 1, captionKey: "stepper.waitKarigar" });

    expect(
      getStepperState({
        status: "WORKING",
        wastageProposalStatus: null,
        jewellerApproved: true,
        karigarApproved: true,
        payment: null,
      })
    ).toEqual({ currentIndex: 2, captionKey: "stepper.checkPiece" });

    expect(
      getStepperState({
        status: "RETURNED",
        wastageProposalStatus: null,
        jewellerApproved: false,
        karigarApproved: true,
        payment: null,
      })
    ).toEqual({ currentIndex: 3, captionKey: "stepper.waitYou" });

    expect(
      getStepperState({
        status: "SETTLED",
        wastageProposalStatus: null,
        jewellerApproved: true,
        karigarApproved: true,
        payment: {
          id: "p1",
          amount: 1000,
          method: "UPI",
          status: "PENDING",
          upiRef: null,
          paidConfirmedAt: null,
          createdAt: new Date().toISOString(),
        },
      })
    ).toEqual({ currentIndex: 4, captionKey: "stepper.waitPay" });

    expect(
      getStepperState({
        status: "SETTLED",
        wastageProposalStatus: null,
        jewellerApproved: true,
        karigarApproved: true,
        payment: {
          id: "p1",
          amount: 1000,
          method: "UPI",
          status: "PAID",
          upiRef: "123456789012",
          paidConfirmedAt: new Date().toISOString(),
          createdAt: new Date().toISOString(),
        },
      })
    ).toEqual({ currentIndex: 5, captionKey: null });
  });

  it("renders all 5 doodle icons and the current caption", () => {
    const markup = html(
      React.createElement(SlipStepper, {
        slip: {
          status: "RETURNED",
          wastageProposalStatus: null,
          jewellerApproved: false,
          karigarApproved: true,
          payment: null,
        },
      })
    );
    expect(markup).toContain("/doodles/bar_s.png");
    expect(markup).toContain("/doodles/hammer.png");
    expect(markup).toContain("/doodles/scale_s.png");
    expect(markup).toContain("/doodles/shield.png");
    expect(markup).toContain("/doodles/coins.png");
    expect(markup).toContain("Waiting for you");
  });

  it("renders WastageMeter in green when within agreed and orange when above", () => {
    const ok = html(React.createElement(WastageMeter, { agreedPct: 3, actualPct: 2.5 }));
    expect(ok).toContain("Agreed: 3%");
    expect(ok).toContain("Actual: 2.5%");
    expect(ok).toContain("var(--green-line)");

    const high = html(React.createElement(WastageMeter, { agreedPct: 3, actualPct: 4.2 }));
    expect(high).toContain("Actual: 4.2%");
    expect(high).toContain("var(--orange-line)");
  });
});
