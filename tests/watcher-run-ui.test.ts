import { afterEach, describe, expect, it, vi } from "vitest";
import { executeWatcherRun } from "@/components/tola/dashboard";
import { translate } from "@/lib/i18n";

describe("P16-02b Watcher manual run UI helper", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("issues POST /api/agents/watcher/run with JSON body and refreshes state on 200", async () => {
    const fetchMock = vi.fn(async () =>
      new Response(JSON.stringify({ ok: true, summary: "2 reminders sent" }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      })
    );
    vi.stubGlobal("fetch", fetchMock);

    const onRefresh = vi.fn(async () => {});
    const toast = vi.fn();
    const ok = await executeWatcherRun({
      onRefresh,
      t: (k) => translate("en", k),
      toast,
    });

    expect(ok).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("/api/agents/watcher/run");
    expect(init.method).toBe("POST");
    expect(init.headers).toEqual({ "Content-Type": "application/json" });
    expect(init.body).toBe(JSON.stringify({ reason: "manual-ui" }));
    expect(onRefresh).toHaveBeenCalledTimes(1);
  });

  it("shows friendly login message on 401 and generic retry message on 500", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Unauthorized" }), { status: 401 }))
    );
    const onRefresh = vi.fn();
    const toast401 = vi.fn();
    const ok401 = await executeWatcherRun({
      onRefresh,
      t: (k) => translate("en", k),
      toast: toast401,
    });
    expect(ok401).toBe(false);
    expect(onRefresh).not.toHaveBeenCalled();
    expect(toast401).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Please log in again to run Watcher",
        variant: "destructive",
      })
    );

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify({ error: "Server error" }), { status: 500 }))
    );
    const toast500 = vi.fn();
    const ok500 = await executeWatcherRun({
      onRefresh,
      t: (k) => translate("en", k),
      toast: toast500,
    });
    expect(ok500).toBe(false);
    expect(toast500).toHaveBeenCalledWith(
      expect.objectContaining({
        description: "Watcher could not run. Try again in a minute.",
        variant: "destructive",
      })
    );
  });
});
