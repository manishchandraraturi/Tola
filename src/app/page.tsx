"use client";

import * as React from "react";
import Login from "@/components/tola/login";
import Dashboard from "@/components/tola/dashboard";
import KarigarView from "@/components/tola/karigar-view";
import Landing from "@/components/tola/landing";
import { SketchButton } from "@/components/tola/sketch";
import type { StateResponse } from "@/components/tola/types";

type Actor = { role: "jeweller" | "karigar"; karigarId?: string; name: string };
type KarigarOption = { id: string; name: string };

const DEMO = process.env.NEXT_PUBLIC_DEMO === "1";

export default function Home() {
  const [actor, setActor] = React.useState<Actor | null>(null);
  const [karigars, setKarigars] = React.useState<KarigarOption[]>([]);
  const [demoReturn, setDemoReturn] = React.useState(false);
  const [pickerOpen, setPickerOpen] = React.useState(false);
  const [loading, setLoading] = React.useState(true);
  const [showLanding, setShowLanding] = React.useState(false);

  // Who am I? The session cookie is the only source of truth.
  const loadMe = React.useCallback(async () => {
    const res = await fetch("/api/auth/me", { cache: "no-store" });
    const data = await res.json();
    setActor(data.actor ?? null);
    setKarigars(data.karigars ?? []);
    setDemoReturn(Boolean(data.demoReturn));
    setLoading(false);
  }, []);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial session load on mount
    void loadMe();
  }, [loadMe]);

  const logout = React.useCallback(async () => {
    await fetch("/api/auth/logout", { method: "POST" });
    setDemoReturn(false);
    setActor(null);
  }, []);

  const switchToKarigar = React.useCallback(
    async (karigarId: string) => {
      const res = await fetch("/api/auth/demo-switch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "to-karigar", karigarId }),
      });
      if (res.ok) {
        setPickerOpen(false);
        await loadMe();
      }
    },
    [loadMe]
  );

  const openKarigarPhone = React.useCallback(() => {
    if (!DEMO || karigars.length === 0) return;
    if (karigars.length === 1) {
      void switchToKarigar(karigars[0].id);
      return;
    }
    setPickerOpen(true);
  }, [karigars, switchToKarigar]);

  const switchBackToJeweller = React.useCallback(async () => {
    const res = await fetch("/api/auth/demo-switch", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "back" }),
    });
    if (res.ok) {
      await loadMe();
    }
  }, [loadMe]);

  React.useEffect(() => {
    window.scrollTo({ top: 0 });
  }, [actor]);

  if (loading) {
    return (
      <div className="paper-bg flex min-h-screen items-center justify-center font-hand">
        <p className="font-sketch text-xl font-bold text-ink">Opening Tola…</p>
      </div>
    );
  }

  if (!actor) {
    if (showLanding) {
      return <Landing onBack={() => setShowLanding(false)} />;
    }
    return (
      <Login
        karigars={karigars}
        onLoggedIn={loadMe}
        onShowLanding={() => setShowLanding(true)}
      />
    );
  }

  if (actor.role === "jeweller") {
    return (
      <>
        <Dashboard
          onExit={logout}
          onOpenKarigar={openKarigarPhone}
          onLogout={logout}
        />
        {DEMO && pickerOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-ink/40 px-4">
            <div className="w-full max-w-sm space-y-3 border-[2.5px] border-ink bg-paper p-5 sketch-c">
              <p className="font-sketch text-xl font-bold text-ink">Karigar&apos;s phone</p>
              <div className="space-y-2">
                {karigars.map((k) => (
                  <SketchButton
                    key={k.id}
                    tone="gold"
                    className="min-h-12 w-full text-lg"
                    onClick={() => void switchToKarigar(k.id)}
                  >
                    {k.name}
                  </SketchButton>
                ))}
              </div>
              <SketchButton
                tone="paper"
                className="min-h-12 w-full"
                onClick={() => setPickerOpen(false)}
              >
                Cancel
              </SketchButton>
            </div>
          </div>
        )}
      </>
    );
  }

  return (
    <KarigarViewWrapper
      onBack={DEMO && demoReturn ? switchBackToJeweller : undefined}
      onLogout={logout}
    />
  );
}

/** Karigar view keeps its own lightweight state refresher. */
function KarigarViewWrapper({
  onBack,
  onLogout,
}: {
  onBack?: () => void;
  onLogout: () => void;
}) {
  const [state, setState] = React.useState<StateResponse | null>(null);

  const refresh = React.useCallback(async () => {
    const res = await fetch("/api/state", { cache: "no-store" });
    if (res.status === 401) {
      onLogout();
      return;
    }
    setState(await res.json());
  }, [onLogout]);

  React.useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial account load on mount
    refresh();
  }, [refresh]);

  if (!state) {
    return (
      <div className="paper-bg flex min-h-screen items-center justify-center font-hand">
        <p className="font-sketch text-xl font-bold text-ink">Opening his account…</p>
      </div>
    );
  }
  return (
    <KarigarView
      state={state}
      onRefresh={refresh}
      onBack={onBack}
      onLogout={onLogout}
    />
  );
}