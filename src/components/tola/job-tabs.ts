import type { SlipRow } from "./types";

type TabSlip = Pick<
  SlipRow,
  "status" | "jewellerApproved" | "karigarApproved" | "wastageProposalStatus" | "disputed" | "payment"
>;

export function isNeedsYou(s: TabSlip): boolean {
  return (
    (s.status === "RETURNED" && !s.jewellerApproved) ||
    s.wastageProposalStatus === "PENDING" ||
    s.disputed ||
    (s.status === "SETTLED" && s.payment !== null && s.payment.status !== "PAID")
  );
}

export function isWithKarigar(s: TabSlip): boolean {
  if (isNeedsYou(s)) return false;
  return (
    s.status === "ISSUED" ||
    s.status === "WORKING" ||
    (s.status === "RETURNED" && s.jewellerApproved && !s.karigarApproved)
  );
}

export function isDone(s: TabSlip): boolean {
  if (isNeedsYou(s) || isWithKarigar(s)) return false;
  return s.status === "SETTLED" && (s.payment === null || s.payment.status === "PAID");
}
