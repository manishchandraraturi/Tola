"use client";

import * as React from "react";
import { GoldBar, SectionTitle, SketchBox, SketchButton, SlipCard } from "./sketch";
import { LanguageSwitcher, useTranslation } from "./language-switcher";

type Props = {
  onOpenDashboard?: () => void;
  onOpenKarigar?: () => void;
  onBack?: () => void;
};

export default function Landing({ onOpenDashboard, onBack }: Props) {
  const { t } = useTranslation();
  const enterApp = onBack ?? onOpenDashboard;

  const workflowSteps = [
    { num: 1, doodle: "bar_s", label: t("home.stepGive") },
    { num: 2, doodle: "phone", label: t("landing.howStep2") },
    { num: 3, doodle: "scale_s", label: t("home.stepCheck") },
    { num: 4, doodle: "shield", label: t("landing.proofBothSign") },
    { num: 5, doodle: "coins", label: t("landing.howStep4") },
    { num: 6, doodle: "passport", label: t("landing.proofPassport") },
  ];

  return (
    <div className="paper-bg flex min-h-screen flex-col font-hand">
      {/* Header */}
      <header className="sticky top-0 z-40 border-b-[2.5px] border-ink bg-paper/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2.5">
          <a href="#top" className="flex min-h-12 items-center gap-2">
            <GoldBar label="1 TOLA" className="h-7 w-12" />
            <span className="font-sketch text-2xl font-bold text-ink">Tola</span>
          </a>
          <div className="ml-auto flex items-center gap-2">
            <LanguageSwitcher />
            {enterApp && (
              <SketchButton tone="gold" onClick={enterApp} className="min-h-12 !px-4 !py-2 text-base">
                {t("landing.tryNow")}
              </SketchButton>
            )}
          </div>
        </div>
      </header>

      <main>
        {/* Hero */}
        <section id="top" className="mx-auto max-w-6xl px-4 pb-12 pt-8 sm:pt-12">
          <div className="text-center">
            <h1 className="font-sketch text-4xl font-bold leading-tight text-ink sm:text-6xl">
              {t("landing.newHeadline")}
            </h1>
            <p className="mx-auto mt-3 max-w-xl font-hand text-xl text-ink-soft sm:text-2xl">
              {t("landing.newSub")}
            </p>
            <p className="mx-auto mt-2 max-w-xl font-sketch text-lg font-bold text-ink sm:text-xl">
              {t("landing.notDigitalPaper")}
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              {enterApp && (
                <SketchButton tone="gold" onClick={enterApp} className="min-h-14 px-6 text-xl">
                  {t("landing.tryNow")}
                </SketchButton>
              )}
              <a
                href="#how-it-works"
                className="sketch-btn flex min-h-14 items-center justify-center border-[2.5px] border-ink bg-white px-6 py-2 font-sketch text-xl font-bold text-ink"
              >
                {t("landing.watchHow")}
              </a>
            </div>
          </div>

          {/* Left jeweller_big, centre SlipCard, right karigar_big */}
          <div className="mt-10 grid items-center justify-items-center gap-4 sm:grid-cols-[1fr_auto_1fr]">
            <img
              src="/doodles/jeweller_big.png"
              alt={t("common.jeweller")}
              className="h-32 w-32 object-contain sm:h-44 sm:w-44"
            />
            <SlipCard
              number={214}
              weightGrams={25.4}
              purity="22K"
              job="Necklace set"
              dueDate={new Date(2026, 10, 12)}
              isWedding
              wastageAgreedPct={3}
              jewellerApproved
              karigarApproved
              className="w-full max-w-[280px]"
              compact
            />
            <img
              src="/doodles/karigar_big.png"
              alt={t("common.karigar")}
              className="h-32 w-32 object-contain sm:h-44 sm:w-44"
            />
          </div>
        </section>

        {/* How it works: balanced 3x2 grid with numbered badges, large doodles, and arrows */}
        <section id="how-it-works" className="mx-auto max-w-6xl px-4 py-12">
          <div className="text-center">
            <SectionTitle>{t("landing.howTitle")}</SectionTitle>
          </div>

          <div className="mt-8 grid grid-cols-1 gap-4 sm:grid-cols-2 md:grid-cols-3">
            {workflowSteps.map((step, i) => (
              <div key={step.num} className="flex flex-col items-stretch gap-3 md:flex-row md:items-center">
                <SketchBox
                  tone="white"
                  variant={(["a", "b", "c", "d"] as const)[i % 4]}
                  className="relative flex min-h-[12rem] flex-1 flex-col items-center justify-center gap-4 p-6 text-center"
                >
                  <span className="inline-flex h-7 w-7 items-center justify-center rounded-full border-[2px] border-ink bg-[var(--gold)] font-sketch text-sm font-bold text-ink">
                    {step.num}
                  </span>
                  <img
                    src={`/doodles/${step.doodle}.png`}
                    alt={step.label}
                    className="h-16 min-h-16 w-auto object-contain"
                  />
                  <p className="font-sketch text-base font-semibold leading-snug text-ink sm:text-lg">
                    {step.label}
                  </p>
                </SketchBox>
                {i < workflowSteps.length - 1 && (
                  <div className="flex items-center justify-center">
                    <span
                      aria-hidden="true"
                      className="font-sketch text-2xl font-bold text-ink md:hidden"
                    >
                      ↓
                    </span>
                    {i % 3 !== 2 && (
                      <span
                        aria-hidden="true"
                        className="hidden font-sketch text-3xl font-bold text-ink md:inline"
                      >
                        →
                      </span>
                    )}
                  </div>
                )}
              </div>
            ))}
          </div>

          <div className="mt-6 flex justify-center">
            <SketchBox tone="paper" variant="c" className="flex items-center gap-3 px-6 py-4">
              <img
                src="/doodles/chain.png"
                alt=""
                className="h-12 w-12 shrink-0 object-contain"
              />
              <p className="font-sketch text-lg font-bold text-ink">{t("landing.proofLocked")}</p>
            </SketchBox>
          </div>
        </section>
      </main>

      {/* Honest status footer */}
      <footer className="mt-auto border-t-[2.5px] border-ink bg-[var(--paper-deep)]">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4">
          <div className="flex items-center gap-2">
            <GoldBar label="1 TOLA" className="h-6 w-10" />
            <span className="font-sketch text-lg font-bold text-ink">Tola</span>
          </div>
          <p className="font-hand text-base text-ink-soft">{t("landing.honestFooter")}</p>
        </div>
      </footer>
    </div>
  );
}
