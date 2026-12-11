"use client";

import * as React from "react";
import { Play, X } from "lucide-react";
import { SketchBox, SketchButton } from "./sketch";
import { useTranslation } from "./language-switcher";
import type { TranslationKey } from "@/lib/i18n";

const TOUR_STORAGE_KEY = "tola.tour.step";
let memoryStep = 0;
const tourListeners = new Set<() => void>();

function readTourStep(): number {
  if (typeof window === "undefined") return 0;
  try {
    const raw = window.sessionStorage.getItem(TOUR_STORAGE_KEY);
    const n = raw ? parseInt(raw, 10) : 0;
    return n >= 1 && n <= 5 ? n : memoryStep;
  } catch {
    return memoryStep;
  }
}

function setTourStep(next: number) {
  memoryStep = next;
  try {
    if (next === 0) {
      window.sessionStorage.removeItem(TOUR_STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(TOUR_STORAGE_KEY, String(next));
    }
  } catch {
    /* ignore */
  }
  tourListeners.forEach((fn) => fn());
}

function subscribeTour(fn: () => void) {
  tourListeners.add(fn);
  return () => {
    tourListeners.delete(fn);
  };
}

const STEPS: Array<{
  num: number;
  titleKey: TranslationKey;
  hintKey: TranslationKey;
  targets: string[];
}> = [
  { num: 1, titleKey: "tour.step1", hintKey: "tour.step1Hint", targets: ["give-gold"] },
  {
    num: 2,
    titleKey: "tour.step2",
    hintKey: "tour.step2Hint",
    targets: ["karigar-confirm", "switch-karigar"],
  },
  {
    num: 3,
    titleKey: "tour.step3",
    hintKey: "tour.step3Hint",
    targets: ["weigh-return", "jobs-tab", "switch-jeweller"],
  },
  {
    num: 4,
    titleKey: "tour.step4",
    hintKey: "tour.step4Hint",
    targets: ["approve-slip", "karigar-approve", "switch-karigar"],
  },
  {
    num: 5,
    titleKey: "tour.step5",
    hintKey: "tour.step5Hint",
    targets: ["check-record", "pay-now", "open-proof"],
  },
];

const HIGHLIGHT_CLASSES = [
  "ring-4",
  "ring-[var(--gold)]",
  "ring-offset-2",
  "animate-pulse",
];

export function DemoTour({
  role,
  onSwitchRole,
  onOpenProof,
}: {
  role: "jeweller" | "karigar";
  onSwitchRole?: () => void;
  onOpenProof?: () => void;
}) {
  const { t } = useTranslation();
  const isDemo = process.env.NEXT_PUBLIC_DEMO === "1";

  const step = React.useSyncExternalStore(
    subscribeTour,
    readTourStep,
    () => 0
  );

  React.useEffect(() => {
    if (!isDemo || step < 1 || step > 5) return;
    const spec = STEPS[step - 1];
    let el: Element | null = null;
    for (const id of spec.targets) {
      el = document.querySelector(`[data-tour="${id}"]`);
      if (el) break;
    }
    if (!el) return;
    el.classList.add(...HIGHLIGHT_CLASSES);
    return () => {
      el?.classList.remove(...HIGHLIGHT_CLASSES);
    };
  }, [isDemo, step, role]);

  if (!isDemo) return null;

  if (step === 0) {
    return (
      <div className="fixed bottom-24 left-4 z-50 sm:bottom-8 sm:left-8">
        <SketchButton
          tone="gold"
          onClick={() => setTourStep(1)}
          className="min-h-12 shadow-md"
        >
          <span className="inline-flex items-center gap-2">
            <Play className="h-4 w-4" aria-hidden="true" />
            {t("goldie.playDemo")}
          </span>
        </SketchButton>
      </div>
    );
  }

  const active = STEPS[step - 1] ?? STEPS[0];
  const needsKarigar = (step === 2 || step === 4) && role === "jeweller";
  const needsJeweller = (step === 3 || step === 4 || step === 5) && role === "karigar";

  return (
    <div className="fixed bottom-24 left-4 right-4 z-50 sm:bottom-8 sm:left-8 sm:right-auto sm:w-80">
      <SketchBox tone="paper" variant="b" className="space-y-3 p-4 shadow-lg">
        <div className="flex items-center justify-between gap-2">
          <p className="font-sketch text-lg font-bold text-ink">{t("tour.title")}</p>
          <button
            type="button"
            onClick={() => setTourStep(0)}
            className="flex min-h-10 items-center gap-1 border-[2px] border-ink bg-white px-2.5 py-1 font-sketch text-sm font-bold text-ink sketch-c"
          >
            <X className="h-4 w-4" aria-hidden="true" />
            {t("tour.stop")}
          </button>
        </div>

        <ol className="space-y-1">
          {STEPS.map((s) => {
            const current = s.num === step;
            return (
              <li key={s.num}>
                <button
                  type="button"
                  onClick={() => setTourStep(s.num)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left font-sketch text-sm ${
                    current
                      ? "bg-[var(--gold)] font-bold text-ink"
                      : "text-ink-soft hover:bg-white"
                  }`}
                >
                  <span className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ink bg-white text-xs font-bold text-ink">
                    {s.num}
                  </span>
                  <span className="truncate">{t(s.titleKey)}</span>
                </button>
              </li>
            );
          })}
        </ol>

        <p className="border-t-2 border-dashed border-ink-soft/40 pt-2 font-hand text-base text-ink">
          {t(active.hintKey)}
        </p>

        <div className="flex flex-wrap items-center gap-2">
          {needsKarigar && onSwitchRole && (
            <SketchButton
              tone="blue"
              data-tour="switch-karigar"
              onClick={onSwitchRole}
              className="min-h-12 flex-1 text-sm"
            >
              {t("tour.switchKarigar")}
            </SketchButton>
          )}
          {needsJeweller && onSwitchRole && (
            <SketchButton
              tone="blue"
              data-tour="switch-jeweller"
              onClick={onSwitchRole}
              className="min-h-12 flex-1 text-sm"
            >
              {t("tour.switchJeweller")}
            </SketchButton>
          )}
          {step === 5 && role === "jeweller" && onOpenProof && (
            <SketchButton
              tone="green"
              data-tour="open-proof"
              onClick={onOpenProof}
              className="min-h-12 flex-1 text-sm"
            >
              {t("tour.openProof")}
            </SketchButton>
          )}
          {step < 5 ? (
            <SketchButton
              tone="gold"
              onClick={() => setTourStep(step + 1)}
              className="ml-auto min-h-12 px-4 text-base"
            >
              {t("tour.next")}
            </SketchButton>
          ) : (
            <SketchButton
              tone="gold"
              onClick={() => setTourStep(0)}
              className="ml-auto min-h-12 px-4 text-base"
            >
              {t("tour.stop")}
            </SketchButton>
          )}
        </div>
      </SketchBox>
    </div>
  );
}
