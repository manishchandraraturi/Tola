import { describe, expect, it } from "vitest";
import { isDone, isNeedsYou, isWithKarigar } from "@/components/tola/job-tabs";
import type { SlipRow } from "@/components/tola/types";

type TabInput = Pick<
  SlipRow,
  "status" | "jewellerApproved" | "karigarApproved" | "wastageProposalStatus" | "disputed" | "payment"
>;

function pay(status: string): SlipRow["payment"] {
  return {
    id: "p1",
    amount: 1000,
    method: "UPI",
    status,
    upiRef: null,
    paidConfirmedAt: null,
    createdAt: "2026-12-01T09:00:00.000Z",
  };
}

describe("job-tabs predicates (P14-02)", () => {
  it("puts a pending offer on an ISSUED slip only in needsYou", () => {
    const s: TabInput = {
      status: "ISSUED",
      jewellerApproved: true,
      karigarApproved: false,
      wastageProposalStatus: "PENDING",
      disputed: false,
      payment: null,
    };
    expect(isNeedsYou(s)).toBe(true);
    expect(isWithKarigar(s)).toBe(false);
    expect(isDone(s)).toBe(false);
  });

  it("puts a RETURNED slip approved by the jeweller only in withKarigar", () => {
    const s: TabInput = {
      status: "RETURNED",
      jewellerApproved: true,
      karigarApproved: false,
      wastageProposalStatus: null,
      disputed: false,
      payment: null,
    };
    expect(isNeedsYou(s)).toBe(false);
    expect(isWithKarigar(s)).toBe(true);
    expect(isDone(s)).toBe(false);
  });

  it("places every slip in exactly one tab and counts add up", () => {
    const slips: TabInput[] = [
      { status: "ISSUED", jewellerApproved: true, karigarApproved: false, wastageProposalStatus: null, disputed: false, payment: null },
      { status: "ISSUED", jewellerApproved: true, karigarApproved: false, wastageProposalStatus: "PENDING", disputed: false, payment: null },
      { status: "WORKING", jewellerApproved: true, karigarApproved: true, wastageProposalStatus: null, disputed: false, payment: null },
      { status: "WORKING", jewellerApproved: true, karigarApproved: true, wastageProposalStatus: null, disputed: true, payment: null },
      { status: "RETURNED", jewellerApproved: false, karigarApproved: false, wastageProposalStatus: null, disputed: false, payment: null },
      { status: "RETURNED", jewellerApproved: true, karigarApproved: false, wastageProposalStatus: null, disputed: false, payment: null },
      { status: "SETTLED", jewellerApproved: true, karigarApproved: true, wastageProposalStatus: null, disputed: false, payment: pay("PENDING") },
      { status: "SETTLED", jewellerApproved: true, karigarApproved: true, wastageProposalStatus: null, disputed: false, payment: pay("PAID") },
      { status: "SETTLED", jewellerApproved: true, karigarApproved: true, wastageProposalStatus: null, disputed: false, payment: null },
    ];

    for (const s of slips) {
      const hits = [isNeedsYou(s), isWithKarigar(s), isDone(s)].filter(Boolean).length;
      expect(hits).toBe(1);
    }

    const total =
      slips.filter(isNeedsYou).length +
      slips.filter(isWithKarigar).length +
      slips.filter(isDone).length;
    expect(total).toBe(slips.length);
  });
});
