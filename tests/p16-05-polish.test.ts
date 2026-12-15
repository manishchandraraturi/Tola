import fs from "node:fs";
import path from "node:path";
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Overview } from "@/components/tola/dashboard";
import { GoldieWidget } from "@/components/tola/goldie";
import Landing from "@/components/tola/landing";
import type { StateResponse } from "@/components/tola/types";
import { dictionaries } from "@/lib/i18n";

function sampleOverviewState(): StateResponse {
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
        goldBalance: 25,
        openSlips: 1,
      },
    ],
    slips: [
      {
        id: "s1",
        number: 1,
        weightGrams: 25,
        purity: "22K",
        job: "Chain",
        isWedding: false,
        dueDate: nowIso,
        wastageAgreedPct: 3,
        status: "WORKING",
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
    stats: {
      goldOut: 25,
      openSlips: 1,
      dueSoon: 0,
      avgPayDays: 0,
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
    ledger: [],
  };
}

describe("P16-05 final polish", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("shows the 4-step How Tola works strip on Home by default in demo mode even if dismissed flag is stored", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    vi.stubGlobal("localStorage", {
      getItem: () => "1",
      setItem: () => {},
      removeItem: () => {},
    });

    const html = renderToStaticMarkup(
      React.createElement(Overview, {
        state: sampleOverviewState(),
        onSelectSlip: () => {},
        onIssue: () => {},
        onOpenJobs: () => {},
      })
    );

    expect(html).toContain("How Tola works");
    expect(html).toContain("Give gold");
    expect(html).toContain("Karigar confirms");
    expect(html).toContain("Check the piece");
    expect(html).toContain("Both agree, pay");
    expect(html).toContain("h-14 w-auto object-contain sm:h-16");
    expect(html).toContain("sm:text-lg");
  });

  it("replaces No arguments on landing with Aims for fewer disputes in en, hi, and kn", () => {
    const html = renderToStaticMarkup(React.createElement(Landing, { onBack: () => {} }));
    expect(html).toContain("Aims for fewer disputes.");
    expect(html.toLowerCase()).not.toContain("no arguments");
    expect(dictionaries.en["landing.newSub"]).toContain("Aims for fewer disputes.");
    expect(dictionaries.hi["landing.newSub"]).toContain("विवाद कम करने का प्रयास");
    expect(dictionaries.kn["landing.newSub"]).toContain("ವಿವಾದ ಕಡಿಮೆ ಮಾಡುವ ಗುರಿ");
  });

  it("keeps Goldie bubble non-blocking with pointer-events-none, 7s auto-hide, and safe offsets", () => {
    const html = renderToStaticMarkup(React.createElement(GoldieWidget));
    expect(html).toContain("pointer-events-none");
    expect(html).toContain("pointer-events-auto");
    expect(html).toContain("bottom-24 right-4");

    const source = fs.readFileSync(
      path.join(process.cwd(), "src", "components", "tola", "goldie.tsx"),
      "utf8"
    );
    expect(source).toContain('role="status"');
    expect(source).toContain("pointer-events-none relative");
    expect(source).toContain("window.setTimeout");
    expect(dictionaries.en["goldie.bubble"]).toBeTruthy();
    expect(dictionaries.hi["goldie.bubble"]).toBeTruthy();
    expect(dictionaries.kn["goldie.bubble"]).toBeTruthy();
  });
});
