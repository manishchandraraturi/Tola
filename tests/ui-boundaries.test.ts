// P10-00b: the App Router boundaries (error / not-found / loading) and the demo
// strip. The suite runs in the node environment with no DOM and no Testing
// Library, so each component is rendered to static markup and read as text —
// the same approach the offline tests already use.
import * as React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, describe, expect, it, vi } from "vitest";
import { DemoBanner } from "@/components/tola/demo-banner";
import AppError from "@/app/error";
import NotFound from "@/app/not-found";
import Loading from "@/app/loading";

/** Render an element the way the server would, with no hydration step. */
function html(element: React.ReactElement) {
  return renderToStaticMarkup(element);
}

describe("demo banner", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("shows the demo warning while demo mode is on", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "1");
    const markup = html(React.createElement(DemoBanner));
    expect(markup).toContain("DEMO MODE: Synthetic data, simulated SMS/UPI");
    expect(markup).toContain('role="status"');
  });

  it("renders nothing when demo mode is off", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "0");
    expect(html(React.createElement(DemoBanner))).toBe("");
  });

  it("renders nothing when demo mode is unset", () => {
    vi.stubEnv("NEXT_PUBLIC_DEMO", "");
    expect(html(React.createElement(DemoBanner))).toBe("");
  });
});

describe("app router boundaries", () => {
  it("renders the friendly error page with a try-again button", () => {
    const reset = vi.fn();
    const error = Object.assign(new Error("boom"), { digest: "digest-abc123" });
    const markup = html(React.createElement(AppError, { error, reset }));

    expect(markup).toContain("Something went wrong");
    expect(markup).toContain("Try again");
    expect(markup).toContain("digest-abc123");
    expect(reset).not.toHaveBeenCalled();
  });

  it("renders the 404 page with a link home", () => {
    const markup = html(React.createElement(NotFound));

    expect(markup).toContain("404");
    expect(markup).toContain("Page not found");
    expect(markup).toContain('href="/"');
  });

  it("renders a loading state that announces itself", () => {
    const markup = html(React.createElement(Loading));

    expect(markup).toContain("Loading the ledger");
    expect(markup).toContain('role="status"');
  });
});
