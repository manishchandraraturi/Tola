import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import Landing from "@/components/tola/landing";
import Login from "@/components/tola/login";

describe("Landing & Login (P13-07)", () => {
  it("renders 10-second hero, 4-step strip, 3 proof points, and honest footer", () => {
    const html = renderToStaticMarkup(React.createElement(Landing, { onBack: () => {} }));

    expect(html).toContain("One gold record. Two taps.");
    expect(html).toContain("Jewellers and karigars sign every step. Aims for fewer disputes.");
    expect(html).toContain("/doodles/jeweller_big.png");
    expect(html).toContain("/doodles/karigar_big.png");
    expect(html).toContain("GOLD SLIP #214");
    expect(html).toContain("Watch how it works");
    expect(html).toContain("/doodles/bar_s.png");
    expect(html).toContain("/doodles/phone.png");
    expect(html).toContain("/doodles/scale_s.png");
    expect(html).toContain("/doodles/coins.png");
    expect(html).toContain("/doodles/shield.png");
    expect(html).toContain("/doodles/chain.png");
    expect(html).toContain("/doodles/passport.png");
    expect(html).toContain("Both sign");
    expect(html).toContain("Every change is visible to both sides");
    expect(html).toContain("Karigar gets his record");
    expect(html).toContain("Sample data. Real tests.");
  });

  it("renders Login with doodle role cards and language switcher", () => {
    const html = renderToStaticMarkup(
      React.createElement(Login, {
        karigars: [{ id: "k1", name: "Ravi Kumar" }],
        onLoggedIn: () => {},
      })
    );

    expect(html).toContain("/doodles/jeweller_big.png");
    expect(html).toContain("/doodles/karigar_big.png");
    expect(html).toContain("EN");
    expect(html).toContain("हिंदी");
    expect(html).toContain("ಕನ್ನಡ");
    expect(html).toContain("Log in");
  });
});
