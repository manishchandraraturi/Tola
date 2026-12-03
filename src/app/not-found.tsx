import * as React from "react";
import { Kicker, NotebookDoodle, SketchBox } from "@/components/tola/sketch";

/** 404 boundary. A plain anchor keeps the page renderable without a router. */
export default function NotFound() {
  return (
    <main className="paper-bg flex min-h-screen items-center justify-center px-4 py-10 font-hand">
      <SketchBox
        tone="paper"
        variant="c"
        className="w-full max-w-xl px-6 py-8 text-center sm:px-10 sm:py-10"
      >
        <NotebookDoodle className="mx-auto h-24 w-32" crossed />
        <Kicker className="mt-4">404</Kicker>
        <h1 className="mt-2 font-sketch text-3xl font-bold text-ink sm:text-4xl">
          404 — Page not found
        </h1>
        <p className="mx-auto mt-3 max-w-md font-hand text-base text-ink-soft">
          This page is not on the ledger. The link may be old, or the slip it pointed to was
          never issued.
        </p>
        <a
          href="/"
          className="mt-6 inline-flex min-h-12 items-center border-[2.5px] border-ink bg-[var(--gold)] px-4 py-2 font-sketch text-sm font-bold text-[#6B4A08] sketch-c transition-transform hover:-translate-y-0.5"
        >
          Back to Tola
        </a>
      </SketchBox>
    </main>
  );
}
