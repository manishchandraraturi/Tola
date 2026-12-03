import * as React from "react";
import { GoldBar } from "@/components/tola/sketch";

/** Route-level loading state — same gold bar the dashboard uses while it fetches. */
export default function Loading() {
  return (
    <main
      role="status"
      aria-live="polite"
      className="paper-bg flex min-h-screen flex-col items-center justify-center gap-5 px-4 py-10 font-hand"
    >
      <GoldBar label="1 TOLA" className="tola-float h-16 w-32" />
      <p className="font-sketch text-xl font-bold text-ink">Loading the ledger…</p>
      <div aria-hidden="true" className="flex w-full max-w-xs flex-col gap-2">
        <span className="h-4 w-full animate-pulse border-[2px] border-ink-soft/40 bg-white sketch-c" />
        <span className="h-4 w-5/6 animate-pulse border-[2px] border-ink-soft/40 bg-white sketch-c" />
        <span className="h-4 w-2/3 animate-pulse border-[2px] border-ink-soft/40 bg-white sketch-c" />
      </div>
    </main>
  );
}
