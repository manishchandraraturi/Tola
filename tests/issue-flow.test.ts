import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { IssuePanel } from "@/components/tola/issue-flow";
import type { KarigarRow } from "@/components/tola/types";

const KARIGARS: KarigarRow[] = [
  {
    id: "k1",
    name: "Ravi Kumar",
    phone: "+91 90000 11111",
    speciality: "Bangles",
    city: "Bengaluru",
    upiId: "ravi@upi",
    passportEnabled: true,
    goldBalance: 24.5,
    openSlips: 2,
  },
  {
    id: "k2",
    name: "Suresh Gowda",
    phone: "+91 90000 22222",
    speciality: "Chains",
    city: "Bengaluru",
    upiId: null,
    passportEnabled: false,
    goldBalance: 10.0,
    openSlips: 1,
  },
];

describe("IssuePanel 3-step flow (P13-04)", () => {
  it("renders Step 1 Who? with karigar doodle cards and 1-2-3 progress dots", () => {
    const html = renderToStaticMarkup(
      React.createElement(IssuePanel, {
        karigars: KARIGARS,
        onCreated: () => {},
      })
    );

    expect(html).toContain("Who?");
    expect(html).toContain("Ravi Kumar");
    expect(html).toContain("Bangles");
    expect(html).toContain("24.5g with him");
    expect(html).toContain("Suresh Gowda");
    expect(html).toContain("/doodles/karigar.png");
    expect(html).toContain("Next");
    expect(html).toContain("How Tola works");
  });
});
