"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { useTranslation } from "./language-switcher";
import type { SlipRow } from "./types";
import type { TranslationKey } from "@/lib/i18n";

const STEPS: Array<{
  doodle: string;
  labelKey: TranslationKey;
}> = [
  { doodle: "bar_s", labelKey: "stepper.given" },
  { doodle: "hammer", labelKey: "stepper.withKarigar" },
  { doodle: "scale_s", labelKey: "stepper.back" },
  { doodle: "shield", labelKey: "stepper.agreed" },
  { doodle: "coins", labelKey: "stepper.paid" },
];

export function getStepperState(slip: Pick<
  SlipRow,
  "status" | "wastageProposalStatus" | "jewellerApproved" | "karigarApproved" | "payment"
>): { currentIndex: number; captionKey: TranslationKey | null } {
  if (slip.status === "ISSUED") {
    return {
      currentIndex: 0,
      captionKey:
        slip.wastageProposalStatus === "PENDING"
          ? "stepper.waitYou"
          : "stepper.waitKarigar",
    };
  }
  if (slip.status === "WORKING") {
    return { currentIndex: 1, captionKey: "stepper.making" };
  }
  if (slip.status === "RETURNED") {
    return {
      currentIndex: 3,
      captionKey:
        slip.jewellerApproved && !slip.karigarApproved
          ? "stepper.waitKarigar"
          : "stepper.waitYou",
    };
  }
  if (slip.status === "SETTLED") {
    if (slip.payment && slip.payment.status !== "PAID") {
      return { currentIndex: 4, captionKey: "stepper.waitPay" };
    }
    return { currentIndex: 5, captionKey: null };
  }
  return { currentIndex: 0, captionKey: null };
}

/** 5-step picture stepper: Given -> With karigar -> Back -> Agreed -> Paid. */
export function SlipStepper({
  slip,
  compact = false,
  className,
}: {
  slip: Pick<
    SlipRow,
    "status" | "wastageProposalStatus" | "jewellerApproved" | "karigarApproved" | "payment"
  >;
  compact?: boolean;
  className?: string;
}) {
  const { t } = useTranslation();
  const { currentIndex, captionKey } = getStepperState(slip);

  return (
    <div className={cn("w-full", className)}>
      <div className="flex items-start justify-between">
        {STEPS.map((step, i) => {
          const completed = i < currentIndex;
          const current = i === currentIndex;
          const future = i > currentIndex;
          const label = t(step.labelKey);

          return (
            <React.Fragment key={step.labelKey}>
              <div className="flex min-w-0 flex-1 flex-col items-center text-center">
                <div
                  className={cn(
                    "relative flex items-center justify-center rounded-full border-[2px] transition-all",
                    compact ? "h-9 w-9" : "h-12 w-12",
                    completed && "border-[var(--green-line)] bg-[var(--green-fill)]",
                    current &&
                      "animate-pulse border-[var(--orange-line)] bg-[var(--orange-fill)] ring-2 ring-[var(--gold)]",
                    future && "border-ink-soft/30 bg-[var(--gray-fill)] grayscale opacity-45"
                  )}
                >
                  <img
                    src={`/doodles/${step.doodle}.png`}
                    alt={label}
                    className={cn("object-contain", compact ? "h-6 w-6" : "h-8 w-8")}
                  />
                </div>
                {!compact && (
                  <span
                    className={cn(
                      "mt-1 font-sketch text-xs font-bold leading-tight",
                      future ? "text-ink-soft/60" : "text-ink"
                    )}
                  >
                    {label}
                  </span>
                )}
                {current && captionKey && (
                  <span
                    className={cn(
                      "mt-1.5 inline-block min-w-[5.5rem] max-w-full whitespace-normal rounded-lg border border-[var(--orange-line)] bg-[var(--orange-fill)] px-2 py-0.5 text-center font-sketch font-bold leading-tight text-[#9C5716] line-clamp-2",
                      compact ? "text-[11px]" : "text-xs"
                    )}
                  >
                    {t(captionKey)}
                  </span>
                )}
              </div>
              {i < STEPS.length - 1 && (
                <div
                  aria-hidden="true"
                  className={cn(
                    "h-[3px] flex-1 self-start",
                    compact ? "mt-4" : "mt-6",
                    i < currentIndex
                      ? "bg-[var(--green-line)]"
                      : "border-t-[2.5px] border-dashed border-ink-soft/35 bg-transparent"
                  )}
                />
              )}
            </React.Fragment>
          );
        })}
      </div>
    </div>
  );
}

/** Horizontal wastage bar comparing agreed % against actual %. */
export function WastageMeter({
  agreedPct,
  actualPct,
  className,
}: {
  agreedPct: number;
  actualPct: number;
  className?: string;
}) {
  const { t } = useTranslation();
  const maxPct = Math.max(agreedPct * 1.6, actualPct * 1.2, 10);
  const agreedPos = Math.min(96, Math.max(4, (agreedPct / maxPct) * 100));
  const actualPos = Math.min(96, Math.max(4, (actualPct / maxPct) * 100));
  const within = actualPct <= agreedPct;

  return (
    <div
      className={cn(
        "border-[2.5px] border-ink bg-white px-4 py-4 sketch-c",
        className
      )}
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <span className="font-sketch text-base font-bold text-ink">
          {t("detail.wastageMeter")}
        </span>
        <span
          className="font-sketch text-3xl font-bold"
          style={{ color: within ? "var(--green-ink)" : "#9C5716" }}
        >
          {t("detail.actualPct", { pct: actualPct })}
        </span>
      </div>

      <div className="relative mt-4 h-6 w-full rounded-full border-[2px] border-ink bg-[var(--gray-fill)] overflow-hidden">
        <div
          className="h-full transition-all"
          style={{
            width: `${actualPos}%`,
            background: within ? "var(--green-line)" : "var(--orange-line)",
          }}
        />
        <div
          aria-hidden="true"
          className="absolute inset-y-0 w-[3px] bg-ink"
          style={{ left: `${agreedPos}%` }}
        />
      </div>

      <div className="mt-2 flex items-center justify-between font-hand text-base text-ink-soft">
        <span>0%</span>
        <span className="font-sketch font-bold text-ink">
          {t("detail.agreedPct", { pct: agreedPct })}
        </span>
        <span>{Math.ceil(maxPct)}%</span>
      </div>
    </div>
  );
}
