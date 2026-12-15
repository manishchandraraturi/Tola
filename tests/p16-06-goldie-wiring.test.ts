import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Agents } from "@/components/tola/dashboard";
import {
  GoldieActionButtons,
  handleGoldieActionClick,
  type GoldieAction,
} from "@/components/tola/goldie";
import type { StateResponse } from "@/components/tola/types";
import { translate } from "@/lib/i18n";

function findButtons(node: React.ReactNode): Array<React.ReactElement<{ onClick?: () => void; "data-goldie-action"?: string }>> {
  const out: Array<React.ReactElement<{ onClick?: () => void; "data-goldie-action"?: string }>> = [];
  if (!node || typeof node !== "object") return out;
  if (Array.isArray(node)) {
    for (const item of node) out.push(...findButtons(item));
    return out;
  }
  const el = node as React.ReactElement<{ children?: React.ReactNode; onClick?: () => void; "data-goldie-action"?: string }>;
  if (el.type === "button") out.push(el);
  if (el.props?.children) out.push(...findButtons(el.props.children));
  return out;
}

function sampleState(): StateResponse {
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
        fairFlag: "Normal for this karigar",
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
    agentRuns: [
      {
        id: "r1",
        agent: "Watcher",
        input: "1 slip",
        decision: "1 reminder",
        provider: "rule",
        latencyMs: 10,
        fallback: true,
        createdAt: nowIso,
      },
    ],
    notifications: [],
  };
}

describe("P16-06 Goldie drawer button wiring", () => {
  it("each of the three drawer buttons triggers onAction with reminder, wastage, or logs and closes the drawer", () => {
    const received: GoldieAction[] = [];
    const setOpen = vi.fn();
    const onAction = vi.fn((action: GoldieAction) => {
      received.push(action);
    });

    const t = (k: Parameters<typeof translate>[1]) => translate("en", k);
    const tree = GoldieActionButtons({
      t,
      onSelect: (action) => handleGoldieActionClick(action, setOpen, onAction),
    });

    const buttons = findButtons(tree);
    expect(buttons).toHaveLength(3);

    for (const btn of buttons) {
      btn.props.onClick?.();
    }

    expect(received).toEqual(["reminder", "wastage", "logs"]);
    expect(onAction).toHaveBeenCalledTimes(3);
    expect(setOpen).toHaveBeenCalledTimes(3);
    expect(setOpen).toHaveBeenNthCalledWith(1, false);
    expect(setOpen).toHaveBeenNthCalledWith(2, false);
    expect(setOpen).toHaveBeenNthCalledWith(3, false);

    const html = renderToStaticMarkup(
      React.createElement(GoldieActionButtons, { t, onSelect: () => {} })
    );
    expect(html).toContain("Draft a reminder");
    expect(html).toContain("Check wastage");
    expect(html).toContain("See developer logs");
  });

  it("highlights Fair-Wastage card + latest job on wastage and opens Developer details on logs", () => {
    const wastageHtml = renderToStaticMarkup(
      React.createElement(Agents, {
        state: sampleState(),
        initialOpen: "fair",
        highlightFair: true,
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(wastageHtml).toContain('id="helper-card-fair"');
    expect(wastageHtml).toContain('id="fair-latest-job"');
    expect(wastageHtml).toContain("ring-4 ring-[var(--gold)]/70");

    const logsHtml = renderToStaticMarkup(
      React.createElement(Agents, {
        state: sampleState(),
        initialLogsOpen: true,
        onPrefill: () => {},
        onSelectSlipByNumber: () => {},
        onRefresh: () => {},
      })
    );
    expect(logsHtml).toContain('id="helper-dev-details"');
    expect(logsHtml).toContain('aria-expanded="true"');
    expect(logsHtml).toContain("Watcher");
  });
});
