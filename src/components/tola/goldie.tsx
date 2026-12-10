"use client";

import * as React from "react";
import { Sheet, SheetContent, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { useTranslation } from "./language-switcher";
import type { TranslationKey } from "@/lib/i18n";

/* =========================================================
   P12-04 — Goldie: the friendly face of the Tola agents.
   A hand-drawn gold coin with eyes and a smile.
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
  return (
    <svg
      viewBox="0 0 120 120"
      className={cn(SIZES[size], "shrink-0", className)}
      role="img"
      aria-label="Goldie, the Tola AI helper"
    >
      {/* coin rim */}
      <circle cx="60" cy="60" r="52" fill="#F2B93B" stroke="#B8860B" strokeWidth="4" />
      {/* coin face */}
      <circle cx="60" cy="60" r="43" fill="#F9D672" stroke="#B8860B" strokeWidth="3" />
      {/* small milled ticks on the rim */}
      <g stroke="#B8860B" strokeWidth="2.5" strokeLinecap="round">
        <line x1="60" y1="8" x2="60" y2="15" />
        <line x1="60" y1="105" x2="60" y2="112" />
        <line x1="8" y1="60" x2="15" y2="60" />
        <line x1="105" y1="60" x2="112" y2="60" />
      </g>
      {/* shine */}
      <path
        d="M32 40 Q26 54 30 68"
        fill="none"
        stroke="#FFF4CF"
        strokeWidth="6"
        strokeLinecap="round"
        opacity="0.9"
      />
      {/* eyes */}
      <circle cx="46" cy="54" r="7.5" fill="#21406B" />
      <circle cx="74" cy="54" r="7.5" fill="#21406B" />
      <circle cx="48.5" cy="51.5" r="2.5" fill="#FFFFFF" />
      <circle cx="76.5" cy="51.5" r="2.5" fill="#FFFFFF" />
      {/* cheeks */}
      <ellipse cx="36" cy="67" rx="6" ry="4" fill="#F6A5A0" opacity="0.75" />
      <ellipse cx="84" cy="67" rx="6" ry="4" fill="#F6A5A0" opacity="0.75" />
      {/* smile */}
      <path
        d="M48 70 Q60 82 72 70"
        fill="none"
        stroke="#21406B"
        strokeWidth="4"
        strokeLinecap="round"
      />
      {/* sparkle */}
      <path
        d="M97 27 L99 33 L105 35 L99 37 L97 43 L95 37 L89 35 L95 33 Z"
        fill="#FFF4CF"
        stroke="#B8860B"
        strokeWidth="1.5"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export type GoldieAction = "reminder" | "wastage" | "logs";

/**
 * Floating helper, bottom right on every dashboard screen.
 * `onAction` lets the dashboard open the matching agent panel.
 */
export function GoldieWidget({ onAction }: { onAction?: (action: GoldieAction) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = React.useState(false);

  const actions: Array<{ id: GoldieAction; labelKey: TranslationKey; tone: string }> = [
    { id: "reminder", labelKey: "goldie.draftReminder", tone: "var(--marker-yellow)" },
    { id: "wastage", labelKey: "goldie.checkWastage", tone: "var(--green-fill)" },
    { id: "logs", labelKey: "goldie.devLogs", tone: "var(--blue-fill)" },
  ];

  return (
    <>
      <div className="fixed bottom-6 right-6 z-50">
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-haspopup="dialog"
          title={t("goldie.open")}
          className="tola-float flex items-center gap-2 border-[2.5px] border-ink bg-[var(--marker-yellow)] py-2 pl-2 pr-4 font-sketch text-base font-bold text-ink sketch-c transition-transform hover:-translate-y-0.5"
        >
          <GoldieAvatar size="sm" />
          {t("goldie.name")}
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

          <div className="flex flex-col gap-3 px-6 py-6">
            {actions.map((action) => (
              <button
                key={action.id}
                type="button"
                onClick={() => {
                  setOpen(false);
                  onAction?.(action.id);
                }}
                className="min-h-14 w-full border-[2.5px] border-ink px-5 py-3 text-left font-sketch text-lg font-bold text-ink sketch-c transition-transform hover:-translate-y-0.5"
                style={{ background: action.tone }}
              >
                {t(action.labelKey)}
              </button>
            ))}
            <p className="mt-2 font-hand text-sm text-ink-soft">{t("goldie.notice")}</p>
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
