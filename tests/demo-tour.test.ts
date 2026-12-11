import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoTour } from "@/components/tola/demo-tour";

describe("DemoTour (P13-08)", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("renders Play demo button when NEXT_PUBLIC_DEMO is 1", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const html = renderToStaticMarkup(React.createElement(DemoTour, { role: "jeweller" }));
    expect(html).toContain("Play demo");
  });

  it("renders nothing when NEXT_PUBLIC_DEMO is off", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "0");
    expect(renderToStaticMarkup(React.createElement(DemoTour, { role: "jeweller" }))).toBe("");
  });

  it("renders nothing when NEXT_PUBLIC_DEMO is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "");
    expect(renderToStaticMarkup(React.createElement(DemoTour, { role: "karigar" }))).toBe("");
  });
});
