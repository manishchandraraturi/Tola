"use client";

import * as React from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useTranslation } from "./language-switcher";
import type { TranslationKey } from "@/lib/i18n";

/* =========================================================
   P12-04c — Goldie: a glossy gold bar with stick arms and legs.
   Inline SVG only, so she stays sharp at every size.
   ========================================================= */

const SIZES = {
  sm: "h-10 w-10",
  md: "h-20 w-20",
  lg: "h-32 w-32",
} as const;

export function GoldieAvatar({
  size = "md",
  className,
}: {
  size?: keyof typeof SIZES;
  className?: string;
}) {
  // One gradient id per instance would be ideal, but the fills are static, so
  // shared ids are safe and keep the markup small.
  return (
    <svg
      viewBox="0 0 120 150"
      className={cn(SIZES[size], "shrink-0 overflow-visible", className)}
      role="img"
      aria-label="Goldie, the Tola AI helper"
    >
      <defs>
        {/* front face: light gold at the top-left, deep gold at the base */}
        <linearGradient id="goldie-front" x1="0" y1="0" x2="0.75" y2="1">
          <stop offset="0%" stopColor="#FFE86B" />
          <stop offset="35%" stopColor="#FFDF00" />
          <stop offset="75%" stopColor="#E5C33A" />
          <stop offset="100%" stopColor="#D4AF37" />
        </linearGradient>
        {/* top face catches the light */}
        <linearGradient id="goldie-top" x1="0" y1="0" x2="0.4" y2="1">
          <stop offset="0%" stopColor="#FFF7C2" />
          <stop offset="60%" stopColor="#FFE24A" />
          <stop offset="100%" stopColor="#F2C92F" />
        </linearGradient>
        {/* right side falls into shadow */}
        <linearGradient id="goldie-side" x1="0" y1="0" x2="1" y2="0">
          <stop offset="0%" stopColor="#D9AE33" />
          <stop offset="100%" stopColor="#A9822A" />
        </linearGradient>
        {/* soft sheen across the left of the bar */}
        <linearGradient id="goldie-sheen" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stopColor="#FFFFFF" stopOpacity="0.55" />
          <stop offset="55%" stopColor="#FFFFFF" stopOpacity="0.05" />
          <stop offset="100%" stopColor="#FFFFFF" stopOpacity="0" />
        </linearGradient>
      </defs>

      {/* ground shadow */}
      <ellipse cx="60" cy="142" rx="45" ry="4.5" fill="#21406B" opacity="0.12" />

      {/* stick legs: a dark line under a gold line gives the sketch look */}
      <g fill="none" strokeLinecap="round">
        <path d="M44 86 L40 128" stroke="#A9822A" strokeWidth="8" />
        <path d="M76 86 L80 128" stroke="#A9822A" strokeWidth="8" />
        <path d="M44 86 L40 128" stroke="#F2C92F" strokeWidth="4" />
        <path d="M76 86 L80 128" stroke="#F2C92F" strokeWidth="4" />
      </g>

      {/* stick arms, slightly curved like the sketch */}
      <g fill="none" strokeLinecap="round">
        <path d="M18 50 C 4 58, 2 70, 10 80" stroke="#A9822A" strokeWidth="8" />
        <path d="M102 50 C 116 58, 118 70, 110 80" stroke="#A9822A" strokeWidth="8" />
        <path d="M18 50 C 4 58, 2 70, 10 80" stroke="#F2C92F" strokeWidth="4" />
        <path d="M102 50 C 116 58, 118 70, 110 80" stroke="#F2C92F" strokeWidth="4" />
      </g>

      {/* top face (bevel) */}
      <path d="M16 34 L104 34 L94 18 L26 18 Z" fill="url(#goldie-top)" stroke="#A9822A" strokeWidth="1.6" strokeLinejoin="round" />

      {/* front face: a wide trapezoid, like a real bar */}
      <path
        d="M16 34 L104 34 L113 88 L7 88 Z"
        fill="url(#goldie-front)"
        stroke="#A9822A"
        strokeWidth="2"
        strokeLinejoin="round"
      />

      {/* right side, in shadow, gives the 3D read */}
      <path d="M104 34 L113 88 L110 88 L101 34 Z" fill="url(#goldie-side)" opacity="0.75" />

      {/* glossy sheen down the left */}
      <path d="M22 38 L44 38 L32 84 L17 84 Z" fill="url(#goldie-sheen)" />

      {/* crisp top highlight line */}
      <path d="M20 33 L100 33" stroke="#FFF9D6" strokeWidth="1.4" strokeLinecap="round" opacity="0.8" />

      {/* face: two big eyes and a small smile */}
      <g>
        <ellipse cx="47" cy="56" rx="7.5" ry="8.5" fill="#21406B" />
        <ellipse cx="73" cy="56" rx="7.5" ry="8.5" fill="#21406B" />
        <circle cx="44.5" cy="52.8" r="2.6" fill="#FFFFFF" />
        <circle cx="70.5" cy="52.8" r="2.6" fill="#FFFFFF" />
        <circle cx="49.5" cy="59.5" r="1.2" fill="#FFFFFF" opacity="0.85" />
        <circle cx="75.5" cy="59.5" r="1.2" fill="#FFFFFF" opacity="0.85" />
      </g>

      {/* cheeks */}
      <ellipse cx="33" cy="67" rx="6" ry="4" fill="#F6A5A0" opacity="0.6" />
      <ellipse cx="87" cy="67" rx="6" ry="4" fill="#F6A5A0" opacity="0.6" />

      {/* smile */}
      <path
        d="M50 68 Q60 78 70 68"
        fill="none"
        stroke="#21406B"
        strokeWidth="3.5"
        strokeLinecap="round"
      />

      {/* sparkle on the top-right corner */}
      <path
        d="M96 8 L98 15 L105 17 L98 19 L96 26 L94 19 L87 17 L94 15 Z"
        fill="#FFF9D6"
        stroke="#A9822A"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type GoldieAction = "reminder" | "wastage" | "logs";

export const GOLDIE_ACTIONS: Array<{ id: GoldieAction; labelKey: TranslationKey; tone: string }> = [
  { id: "reminder", labelKey: "goldie.draftReminder", tone: "var(--marker-yellow)" },
  { id: "wastage", labelKey: "goldie.checkWastage", tone: "var(--green-fill)" },
  { id: "logs", labelKey: "goldie.devLogs", tone: "var(--blue-fill)" },
];

export function handleGoldieActionClick(
  action: GoldieAction,
  setOpen: (open: boolean) => void,
  onAction?: (action: GoldieAction) => void
) {
  setOpen(false);
  onAction?.(action);
}

export function GoldieActionButtons({
  t,
  onSelect,
}: {
  t: (key: TranslationKey) => string;
  onSelect: (action: GoldieAction) => void;
}) {
  return (
    <div className="flex flex-col gap-3 px-6 py-6">
      <p className="font-sketch text-lg font-bold text-ink">{t("goldie.whatDo")}</p>
      {GOLDIE_ACTIONS.map((action) => (
        <button
          key={action.id}
          type="button"
          data-goldie-action={action.id}
          onClick={() => onSelect(action.id)}
          className="min-h-14 w-full border-[2.5px] border-ink px-5 py-3 text-left font-sketch text-lg font-bold text-ink sketch-c transition-transform hover:-translate-y-0.5"
          style={{ background: action.tone }}
        >
          {t(action.labelKey)}
        </button>
      ))}
      <p className="mt-2 font-hand text-sm text-ink-soft">{t("goldie.notice")}</p>
    </div>
  );
}

const subscribeNoop = () => () => {};

/**
 * Floating helper, fixed to the bottom-right corner of every dashboard screen.
 * `onAction` lets the dashboard open the matching agent panel.
 */
export function GoldieWidget({ onAction }: { onAction?: (action: GoldieAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);
  const [bubbleDismissed, setBubbleDismissed] = React.useState(false);

  const alreadyGreeted = React.useSyncExternalStore(
    subscribeNoop,
    () => {
      try {
        return window.sessionStorage.getItem("tola.goldie.greeted") === "1";
      } catch {
        return false;
      }
    },
    () => true
  );
  const showBubble = !alreadyGreeted && !bubbleDismissed;

  function dismissGreeting() {
    setBubbleDismissed(true);
    try {
      window.sessionStorage.setItem("tola.goldie.greeted", "1");
    } catch {
      /* ignore */
    }
  }

  React.useEffect(() => {
    if (!showBubble) return;
    const timer = window.setTimeout(() => {
      setBubbleDismissed(true);
      try {
        window.sessionStorage.setItem("tola.goldie.greeted", "1");
      } catch {
        /* ignore */
      }
    }, 7000);
    return () => window.clearTimeout(timer);
  }, [showBubble]);

  return (
    <>
      <div className="pointer-events-none fixed bottom-24 right-4 z-40 flex flex-col items-end gap-2 sm:bottom-6 sm:right-6">
        {showBubble && (
          <div
            role="status"
            className="pointer-events-none relative mr-2 max-w-[230px] border-[2.5px] border-ink bg-white px-4 py-3 text-left font-hand text-base leading-snug text-ink shadow-[3px_3px_0_0_rgba(33,64,107,0.12)] sketch-c"
          >
            {t("goldie.bubble")}
            <span
              aria-hidden="true"
              className="absolute -bottom-[9px] right-9 h-4 w-4 rotate-45 border-b-[2.5px] border-r-[2.5px] border-ink bg-white"
            />
          </div>
        )}
        <button
          type="button"
          onClick={() => {
            dismissGreeting();
            setOpen(true);
          }}
          aria-haspopup="dialog"
          title={t("goldie.open")}
          className="pointer-events-auto animate-float rounded-full p-1 transition-transform hover:scale-105 focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[var(--gold)]/60"
        >
          <GoldieAvatar size="lg" className="drop-shadow-[0_10px_14px_rgba(33,64,107,0.16)]" />
        </button>
      </div>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent
          side="right"
          className="w-full max-w-md overflow-y-auto border-l-[3px] border-ink bg-paper p-0 font-hand"
        >
          <SheetHeader className="border-b-2 border-dashed border-ink-soft/50 px-6 pb-6 pt-14 text-left">
            <div className="flex items-center gap-4">
              <GoldieAvatar size="md" />
              <div>
                <SheetTitle className="font-sketch text-2xl font-bold text-ink">
                  {t("goldie.hi")}
                </SheetTitle>
                <p className="font-hand text-base leading-snug text-ink-soft">
                  {t("goldie.intro")}
                </p>
              </div>
            </div>
          </SheetHeader>

          <GoldieActionButtons
            t={t}
            onSelect={(action) => handleGoldieActionClick(action, setOpen, onAction)}
          />
        </SheetContent>
      </Sheet>
    </>
  );
}
