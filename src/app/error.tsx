"use client";

import * as React from "react";
import { Kicker, NotebookDoodle, SketchBox, SketchButton } from "@/components/tola/sketch";

/**
 * Route-level error boundary. Nothing here deletes data: the ledger is
 * append-only, so the honest message is "try again", not "we lost your work".
 */
export default function AppError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <main className="paper-bg flex min-h-screen items-center justify-center px-4 py-10 font-hand">
      <SketchBox
        tone="paper"
        variant="b"
        className="w-full max-w-xl px-6 py-8 text-center sm:px-10 sm:py-10"
      >
        <NotebookDoodle className="mx-auto h-24 w-32" crossed />
        <Kicker className="mt-4">Tola</Kicker>
        <h1 className="mt-2 font-sketch text-3xl font-bold text-ink sm:text-4xl">
          Something went wrong
        </h1>
        <p className="mx-auto mt-3 max-w-md font-hand text-base text-ink-soft">
          The page could not finish loading. No slip or ledger entry is lost — the record is
          append-only. Try again, and if it keeps happening go back to the dashboard.
        </p>
        {error.digest && (
          <p className="mt-2 font-mono text-xs text-ink-soft">Reference: {error.digest}</p>
        )}
        <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
          <SketchButton tone="gold" onClick={reset} className="min-h-12 font-bold">
            Try again
          </SketchButton>
          <a
            href="/"
            className="flex min-h-12 items-center border-[2.5px] border-ink bg-white px-4 py-2 font-sketch text-sm font-bold text-ink sketch-c transition-transform hover:-translate-y-0.5"
          >
            Back to Tola
          </a>
        </div>
      </SketchBox>
    </main>
  );
}
