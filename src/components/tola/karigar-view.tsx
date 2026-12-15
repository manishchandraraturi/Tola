"use client";

import * as React from "react";
import {
  ArrowLeft,
  BadgeCheck,
  ChevronDown,
  Coins,
  Download,
  Home,
  LogOut,
  ScrollText,
  User,
  Volume2,
} from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DueChip, SketchBox, SketchButton } from "./sketch";
import { SlipStepper } from "./slip-stepper";
import {
  DisputeBox,
  PaymentClockChip,
  PaymentPanel,
  WastageProposalBox,
  useOtpAction,
} from "./slips";
import {
  fmtDate,
  fmtDateTime,
  fmtRupees,
  type SlipRow,
  type StateResponse,
} from "./types";
import { useToast } from "@/hooks/use-toast";
import { OfflineBanner } from "./offline-banner";
import { DemoTour } from "./demo-tour";
import { useOnlineStatus } from "@/lib/offline";
import {
  LanguageSwitcher,
  setLanguage,
  useTranslation,
} from "./language-switcher";

async function post(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "");
  return data;
}

function VerifyChain() {
  const { t } = useTranslation();
  const [result, setResult] = React.useState<null | {
    ok: boolean;
    checked: number;
    brokenAtSeq?: number;
  }>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  async function verify() {
    setBusy(true);
    setError(null);
    try {
      const res = await fetch("/api/ledger/verify", { cache: "no-store" });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error((body as { error?: string }).error ?? "");
      setResult(body as { ok: boolean; checked: number; brokenAtSeq?: number });
    } catch (e) {
      setResult(null);
      setError(e instanceof Error && e.message ? e.message : t("ledger.verifyFailed"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <SketchButton
        tone="paper"
        onClick={verify}
        disabled={busy}
        className="min-h-12 !px-3 !py-2 text-base"
      >
        {t("ledger.verify")}
      </SketchButton>
      {result &&
        (result.ok ? (
          <span
            className="stamp"
            style={{
              background: "var(--green-fill)",
              border: "2px solid var(--green-line)",
              color: "var(--green-ink)",
            }}
          >
            {t("ledger.ok", { count: result.checked })}
          </span>
        ) : (
          <span
            className="stamp"
            style={{
              background: "var(--salmon-fill)",
              border: "2px solid var(--marker-red)",
              color: "var(--ink)",
            }}
          >
            {t("ledger.broken", { seq: result.brokenAtSeq ?? "?" })}
          </span>
        ))}
      {error && <span className="font-hand text-base text-[var(--red-ink)]">{error}</span>}
    </div>
  );
}

function UpiIdForm({ current, onSaved }: { current: string | null; onSaved: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [value, setValue] = React.useState(current ?? "");
  const [saving, setSaving] = React.useState(false);

  async function save() {
    setSaving(true);
    try {
      await post("/api/karigar/upi", { upiId: value.trim() });
      toast({ title: t("upi.saved"), description: t("upi.savedHint") });
      onSaved();
    } catch (e) {
      toast({
        title: t("upi.saveFailed"),
        description: (e as Error).message || t("common.error"),
        variant: "destructive",
      });
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="border-[2px] border-ink bg-white px-3 py-3 sketch-c">
      <label htmlFor="karigar-upi" className="font-hand text-base text-ink-soft">
        {t("karigar.upiWhere")}
      </label>
      <input
        id="karigar-upi"
        value={value}
        onChange={(e) => setValue(e.target.value)}
        placeholder="name@bank"
        autoComplete="off"
        spellCheck={false}
        className="mt-1 min-h-12 w-full border-[2px] border-ink bg-paper px-3 py-2 font-mono text-base text-ink sketch-c outline-none"
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <SketchButton
          tone="green"
          onClick={save}
          disabled={saving || !value.trim()}
          className="min-h-12 !px-4 !py-2 text-base"
        >
          {saving ? t("common.saving") : t("karigar.upiSave")}
        </SketchButton>
        {current ? (
          <span className="font-hand text-base text-ink-soft">
            {t("karigar.payingTo", { id: current })}
          </span>
        ) : (
          <span className="font-hand text-base text-marker-red">{t("karigar.noUpi")}</span>
        )}
      </div>
    </div>
  );
}

const subscribeNoop = () => () => {};

type KarigarTab = "home" | "jobs" | "money" | "me";

export default function KarigarView({
  state,
  onRefresh,
  onBack,
  onLogout,
}: {
  state: StateResponse;
  onRefresh: () => void;
  onBack?: () => void;
  onLogout: () => void;
}) {
  const { toast } = useToast();
  const { t, language } = useTranslation();
  const online = useOnlineStatus();
  const { request: requestOtp, dialog: otpDialog, busy: otpBusy } = useOtpAction(onRefresh);

  const [tab, setTab] = React.useState<KarigarTab>("home");
  const [karigarId, setKarigarId] = React.useState(state.karigars[0]?.id ?? "");
  const [passportLink, setPassportLink] = React.useState<string | null>(null);
  const [showDoneJobs, setShowDoneJobs] = React.useState(false);
  const [showAllPayments, setShowAllPayments] = React.useState(false);
  const [showWastage, setShowWastage] = React.useState(false);
  const [langDismissed, setLangDismissed] = React.useState(false);
  const [issueSheetSlip, setIssueSheetSlip] = React.useState<SlipRow | null>(null);
  const [issueSheetMode, setIssueSheetMode] = React.useState<"menu" | "wastage" | "dispute">("menu");
  const [activePaymentSlipId, setActivePaymentSlipId] = React.useState<string | null>(null);

  const hasStoredLang = React.useSyncExternalStore(
    subscribeNoop,
    () => {
      try {
        return Boolean(window.localStorage.getItem("tola.language"));
      } catch {
        return true;
      }
    },
    () => true
  );
  const showLangPicker = !hasStoredLang && !langDismissed;

  const hasSpeech = React.useSyncExternalStore(
    subscribeNoop,
    () => typeof window !== "undefined" && "speechSynthesis" in window,
    () => false
  );

  const me = state.karigars.find((k) => k.id === karigarId) ?? state.karigars[0];
  const mySlips = state.slips.filter((s) => s.karigarId === (me?.id ?? karigarId));

  const isWaitingForMe = (s: SlipRow) =>
    s.status === "ISSUED" ||
    (s.status === "RETURNED" && !s.karigarApproved) ||
    (s.status === "SETTLED" && s.payment !== null && s.payment.status !== "PAID");

  const isDone = (s: SlipRow) =>
    s.status === "SETTLED" && (s.payment === null || s.payment.status === "PAID");

  const waitingSlips = mySlips.filter(isWaitingForMe);
  const activeJobs = mySlips.filter((s) => !isDone(s));
  const doneJobs = mySlips.filter(isDone);
  const paymentSlips = mySlips.filter((s) => s.payment);
  const paidTotal = paymentSlips.reduce((a, s) => a + (s.payment?.amount ?? 0), 0);
  const settledWithWastage = mySlips.filter(
    (s) => s.status === "SETTLED" && s.wastageActualPct !== null
  );

  function speakCard(text: string) {
    if (typeof window === "undefined" || !("speechSynthesis" in window)) return;
    try {
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.lang = language === "hi" ? "hi-IN" : language === "kn" ? "kn-IN" : "en-IN";
      window.speechSynthesis.speak(utter);
    } catch {
      /* ignore */
    }
  }

  function downloadRecord() {
    const header = [
      "Slip Number",
      "Job",
      "Weight (g)",
      "Agreed Wastage %",
      "Actual Wastage %",
      "Due Date",
      "Status",
      "Labour Charges (₹)",
    ];
    const cell = (value: string | number | null | undefined) => {
      const text = value === null || value === undefined ? "" : String(value);
      return `"${text.replace(/"/g, '""')}"`;
    };
    const rows = mySlips.map((s) =>
      [
        s.number,
        s.job,
        s.weightGrams.toFixed(2),
        s.wastageAgreedPct,
        s.wastageActualPct ?? "",
        fmtDate(s.dueDate),
        s.status,
        s.payment?.amount ?? s.makingCharges ?? 0,
      ]
        .map(cell)
        .join(",")
    );
    const csv = `\uFEFF${[header.map(cell).join(","), ...rows].join("\r\n")}`;
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "my-tola-record.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    toast({
      title: t("record.downloaded"),
      description:
        mySlips.length === 1
          ? t("record.exportedOne")
          : t("record.exported", { count: mySlips.length }),
    });
  }

  async function togglePassport() {
    try {
      const data = await post("/api/karigar/passport/toggle");
      if (!data.passportEnabled || !data.passportToken) {
        setPassportLink(null);
        toast({ title: t("passport.off"), description: t("passport.offHint") });
        onRefresh();
        return;
      }
      const url = `${window.location.origin}/passport/${data.passportToken}`;
      setPassportLink(url);
      onRefresh();
      try {
        await navigator.clipboard.writeText(url);
        toast({ title: t("passport.copied"), description: t("passport.copiedHint") });
      } catch {
        toast({ title: t("passport.on"), description: t("passport.onHint") });
      }
    } catch (e) {
      toast({
        title: t("passport.failed"),
        description: e instanceof Error && e.message ? e.message : t("action.tryAgain"),
        variant: "destructive",
      });
    }
  }

  if (showLangPicker) {
    return (
      <div className="paper-bg flex min-h-screen flex-col items-center justify-center px-6 py-10 font-hand">
        <div className="w-full max-w-sm space-y-6 text-center">
          <img
            src="/doodles/karigar_big.png"
            alt=""
            className="mx-auto h-28 w-28 object-contain"
          />
          <h1 className="font-sketch text-3xl font-bold text-ink">{t("kv.chooseLang")}</h1>
          <div className="space-y-3">
            {(
              [
                { id: "kn", label: "ಕನ್ನಡ" },
                { id: "hi", label: "हिन्दी" },
                { id: "en", label: "English" },
              ] as const
            ).map((opt) => (
              <SketchButton
                key={opt.id}
                tone="gold"
                className="min-h-16 w-full text-2xl"
                onClick={() => {
                  setLanguage(opt.id);
                  setLangDismissed(true);
                }}
              >
                {opt.label}
              </SketchButton>
            ))}
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="paper-bg flex min-h-screen flex-col pb-24 font-hand">
      {/* Compact top bar */}
      <header className="sticky top-0 z-40 border-b-[2.5px] border-ink bg-paper/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-lg items-center gap-3 px-4 py-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              aria-label={t("karigar.back")}
              className="flex min-h-12 items-center gap-1.5 border-[2px] border-ink bg-white px-3 font-sketch text-sm font-bold text-ink sketch-c"
            >
              <ArrowLeft className="h-4 w-4 text-ink" />
              <span>{t("karigar.back")}</span>
            </button>
          )}
          <p className="truncate font-sketch text-xl font-bold text-ink">
            {t("kv.hello", { name: me?.name ?? "" })}
          </p>
        </div>
      </header>

      <OfflineBanner />

      <main className="mx-auto w-full max-w-lg flex-1 space-y-5 px-4 py-4">
        {/* -------- HOME TAB -------- */}
        {tab === "home" && (
          <>
            {/* Big yellow card: Gold in my hand */}
            <SketchBox tone="yellow" variant="b" className="px-4 py-4">
              <div className="flex items-center gap-4">
                <img
                  src="/doodles/bar_s.png"
                  alt=""
                  className="h-16 w-16 shrink-0 object-contain"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-sketch text-base font-bold text-ink">
                    {t("kv.goldInHand")}
                  </p>
                  <p className="font-sketch text-[48px] font-bold leading-none text-ink">
                    {(me?.goldBalance ?? 0).toFixed(1)} g
                  </p>
                </div>
              </div>
            </SketchBox>

            {/* Waiting for me (at most 2 cards) */}
            <section className="space-y-3">
              <h2 className="font-sketch text-xl font-bold text-ink">
                {t("kv.waitingForMe")}
              </h2>

              {waitingSlips.length === 0 ? (
                <SketchBox
                  tone="paper"
                  variant="c"
                  className="flex flex-col items-center gap-3 px-5 py-6 text-center"
                >
                  <img
                    src="/doodles/shield.png"
                    alt=""
                    className="h-14 w-14 object-contain"
                  />
                  <p className="font-hand text-lg text-ink">{t("kv.nothingWaiting")}</p>
                  <SketchButton
                    tone="gold"
                    className="min-h-12"
                    onClick={() => setTab("jobs")}
                  >
                    {t("kv.seeMyJobs")}
                  </SketchButton>
                </SketchBox>
              ) : (
                waitingSlips.slice(0, 2).map((s) => {
                  const actionLabel =
                    s.status === "ISSUED"
                      ? t("kv.yesGotGold")
                      : s.status === "RETURNED"
                        ? t("kv.yesAgree")
                        : t("kv.gotMoney");
                  const spoken = `${s.job}. ${s.weightGrams.toFixed(1)} ${t("issue.grams")}. ${actionLabel}`;

                  return (
                    <SketchBox key={s.id} tone="white" variant="a" className="space-y-3 p-4">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="font-sketch text-xl font-bold text-ink">{s.job}</p>
                          <p className="font-hand text-base text-ink-soft">
                            #{s.number} · {s.weightGrams.toFixed(1)}g {s.purity}
                          </p>
                        </div>
                        {hasSpeech && (
                          <button
                            type="button"
                            onClick={() => speakCard(spoken)}
                            aria-label={t("kv.readAloud")}
                            className="flex min-h-12 min-w-12 items-center justify-center border-[2px] border-ink bg-paper sketch-c"
                          >
                            <Volume2 className="h-5 w-5 text-ink" />
                          </button>
                        )}
                      </div>

                      {s.status === "ISSUED" && (
                        <SketchButton
                          tone="green"
                          data-tour="karigar-confirm"
                          className="min-h-14 w-full text-xl"
                          disabled={s.wastageProposalStatus === "PENDING" || otpBusy || !online}
                          onClick={() =>
                            requestOtp({
                              purpose: "confirm",
                              targetId: s.id,
                              title: t("otp.signConfirm", { slip: s.number }),
                              success: t("karigar.confirmDone"),
                              run: ({ challengeId, otp }) =>
                                post(`/api/slips/${s.id}/confirm`, {
                                  challengeId,
                                  code: otp,
                                }),
                            })
                          }
                        >
                          {t("kv.yesGotGold")}
                        </SketchButton>
                      )}

                      {s.status === "RETURNED" && (
                        <SketchButton
                          tone="green"
                          data-tour="karigar-approve"
                          className="min-h-14 w-full text-xl"
                          disabled={s.karigarApproved || s.disputed || otpBusy || !online}
                          onClick={() =>
                            requestOtp({
                              purpose: "approve",
                              targetId: s.id,
                              title: t("otp.signApprove", { slip: s.number }),
                              success: t("karigar.approveDone"),
                              run: ({ challengeId, otp }) =>
                                post(`/api/slips/${s.id}/approve`, {
                                  challengeId,
                                  code: otp,
                                }),
                            })
                          }
                        >
                          <span className="sr-only">{t("action.approve")}</span>
                          {t("kv.yesAgree")}
                        </SketchButton>
                      )}

                      {s.status === "SETTLED" && (
                        <div className="space-y-2">
                          <p className="font-sketch text-base font-bold text-ink">
                            {t("kv.confirmMoneyTitle")}
                          </p>
                          <PaymentPanel
                            slip={s}
                            side="karigar"
                            onRefresh={onRefresh}
                            compact
                          />
                          {activePaymentSlipId !== s.id && (
                            <SketchButton
                              tone="green"
                              className="min-h-14 w-full text-xl"
                              disabled={!online}
                              onClick={() => setActivePaymentSlipId(s.id)}
                            >
                              {t("kv.gotMoney")}
                            </SketchButton>
                          )}
                        </div>
                      )}

                      {!online && (
                        <p className="font-hand text-base font-bold text-marker-red">
                          {t("offline.signature_disabled")}
                        </p>
                      )}
                    </SketchBox>
                  );
                })
              )}

              {otpDialog && (
                <div className="space-y-2 border-[2.5px] border-ink bg-white p-3 sketch-c">
                  <div className="flex items-center gap-2">
                    <img src="/doodles/phone.png" alt="" className="h-10 w-10 object-contain" />
                    <p className="font-sketch text-base font-bold text-ink">
                      {t("kv.enterCodeHint")}
                    </p>
                  </div>
                  {otpDialog}
                </div>
              )}
            </section>
          </>
        )}

        {/* -------- JOBS TAB -------- */}
        {tab === "jobs" && (
          <section className="space-y-3">
            <h2 className="font-sketch text-2xl font-bold text-ink">{t("kv.myJobs")}</h2>

            {activeJobs.length === 0 ? (
              <SketchBox
                tone="paper"
                variant="c"
                className="flex flex-col items-center gap-3 px-5 py-6 text-center"
              >
                <img src="/doodles/hammer.png" alt="" className="h-14 w-14 object-contain" />
                <p className="font-hand text-lg text-ink">{t("karigar.noSlips")}</p>
              </SketchBox>
            ) : (
              activeJobs.map((s) => (
                <SketchBox key={s.id} tone="white" variant="b" className="space-y-2 p-4">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-sketch text-lg font-bold text-ink">{s.job}</span>
                        <span className="font-hand text-base text-ink-soft">#{s.number}</span>
                        {s.isWedding && (
                          <span
                            className="stamp"
                            style={{
                              background: "var(--salmon-fill)",
                              border: "2px solid var(--marker-red)",
                              color: "var(--marker-red)",
                            }}
                          >
                            {t("slips.wedding")}
                          </span>
                        )}
                      </div>
                      <p className="font-hand text-base text-ink-soft">
                        {s.weightGrams.toFixed(1)}g {s.purity}
                      </p>
                    </div>
                    <DueChip
                      day={fmtDate(s.dueDate, false)}
                      month={new Date(s.dueDate)
                        .toLocaleDateString("en-IN", { month: "short" })
                        .toUpperCase()}
                    />
                  </div>

                  <SlipStepper slip={s} compact />

                  {(s.status === "ISSUED" || s.status === "WORKING" || s.status === "RETURNED") && (
                    <button
                      type="button"
                      onClick={() => {
                        setIssueSheetSlip(s);
                        setIssueSheetMode("menu");
                      }}
                      className="min-h-12 font-sketch text-base font-bold text-[var(--red-ink)] underline"
                    >
                      {t("kv.notRight")}
                    </button>
                  )}
                </SketchBox>
              ))
            )}

            {doneJobs.length > 0 && (
              <div className="pt-2">
                <SketchButton
                  tone="paper"
                  className="min-h-12 w-full"
                  onClick={() => setShowDoneJobs((v) => !v)}
                >
                  {t("kv.doneCount", { count: doneJobs.length })}
                </SketchButton>
                {showDoneJobs && (
                  <div className="mt-3 space-y-2">
                    {doneJobs.map((s) => (
                      <SketchBox key={s.id} tone="green" variant="c" className="px-4 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-sketch text-base font-bold text-ink">
                            {s.job} · #{s.number}
                          </span>
                          <span className="font-sketch text-base font-bold text-ink">
                            {s.weightGrams.toFixed(1)}g
                          </span>
                        </div>
                      </SketchBox>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>
        )}

        {/* -------- MONEY TAB -------- */}
        {tab === "money" && (
          <section className="space-y-4">
            <SketchBox tone="green" variant="b" className="px-4 py-5">
              <div className="flex items-center gap-4">
                <img
                  src="/doodles/coins.png"
                  alt=""
                  className="h-16 w-16 shrink-0 object-contain"
                />
                <div>
                  <p className="font-sketch text-base font-bold text-[var(--green-ink)]">
                    {t("kv.moneyIGot")}
                  </p>
                  <p className="font-sketch text-4xl font-bold text-ink">
                    {fmtRupees(paidTotal)}
                  </p>
                </div>
              </div>
            </SketchBox>

            {paymentSlips.length === 0 ? (
              <p className="font-hand text-base text-ink-soft">{t("karigar.nothingYet")}</p>
            ) : (
              <div className="space-y-2">
                {(showAllPayments ? paymentSlips : paymentSlips.slice(0, 3)).map((s) => (
                  <div
                    key={s.id}
                    className="space-y-2 border-[2px] border-[var(--green-line)] bg-[var(--green-fill)] px-3 py-3 sketch-c"
                  >
                    <div className="flex items-center gap-2">
                      <BadgeCheck className="h-5 w-5 text-[var(--green-ink)]" />
                      <p className="font-hand text-base text-ink">
                        {t("karigar.slipPaid", {
                          number: s.number,
                          amount: fmtRupees(s.payment?.amount ?? 0),
                        })}
                      </p>
                      <PaymentClockChip slip={s} className="ml-auto" />
                    </div>
                    {s.paidAt && (
                      <p className="font-hand text-sm text-ink-soft">{fmtDateTime(s.paidAt)}</p>
                    )}
                    {s.payment && s.payment.status !== "PAID" && (
                      <PaymentPanel slip={s} side="karigar" onRefresh={onRefresh} compact />
                    )}
                  </div>
                ))}

                {!showAllPayments && paymentSlips.length > 3 && (
                  <SketchButton
                    tone="paper"
                    className="min-h-12 w-full"
                    onClick={() => setShowAllPayments(true)}
                  >
                    {t("kv.seeAll")}
                  </SketchButton>
                )}
              </div>
            )}
          </section>
        )}

        {/* -------- ME TAB -------- */}
        {tab === "me" && (
          <section className="space-y-4">
            {state.karigars.length > 1 && (
              <SketchBox tone="white" variant="c" className="px-4 py-3">
                <label className="block font-sketch text-base font-bold text-ink">
                  {t("karigar.viewingAs")}
                  <select
                    value={karigarId}
                    onChange={(e) => setKarigarId(e.target.value)}
                    className="mt-1 min-h-12 w-full border-[2px] border-ink bg-white px-3 py-2 font-hand text-base text-ink sketch-c"
                  >
                    {state.karigars.map((k) => (
                      <option key={k.id} value={k.id}>
                        {k.name}
                      </option>
                    ))}
                  </select>
                </label>
              </SketchBox>
            )}

            {/* Share my Passport */}
            <SketchBox tone="paper" variant="a" className="space-y-3 px-4 py-4">
              <div className="flex items-center gap-3">
                <img
                  src="/doodles/passport.png"
                  alt=""
                  className="h-12 w-12 shrink-0 object-contain"
                />
                <div className="min-w-0 flex-1">
                  <p className="font-sketch text-lg font-bold text-ink">
                    {t("kv.passportToggle")}
                  </p>
                  <p className="font-hand text-sm text-ink-soft">{t("passport.privacy")}</p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(passportLink || me?.passportEnabled)}
                  onClick={togglePassport}
                  className={`min-h-12 rounded-full border-[2px] border-ink px-4 font-sketch text-base font-bold ${
                    passportLink || me?.passportEnabled
                      ? "bg-[var(--green-fill)] text-[var(--green-ink)]"
                      : "bg-white text-ink-soft"
                  }`}
                >
                  {passportLink || me?.passportEnabled ? t("kv.on") : t("kv.off")}
                </button>
              </div>
              {passportLink && (
                <code className="block break-all font-mono text-sm text-ink">
                  {passportLink}
                </code>
              )}
            </SketchBox>

            {/* My record (CSV) */}
            <SketchButton
              tone="paper"
              className="min-h-12 w-full"
              onClick={downloadRecord}
              disabled={mySlips.length === 0}
            >
              <span className="inline-flex items-center gap-2">
                <Download className="h-5 w-5" />
                {t("passport.downloadRecord")}
              </span>
            </SketchButton>

            {/* My UPI id */}
            <UpiIdForm key={me?.upiId ?? "no-upi"} current={me?.upiId ?? null} onSaved={onRefresh} />

            {/* Wastage history */}
            <div className="border-[2px] border-ink-soft/60 bg-white sketch-c">
              <button
                type="button"
                onClick={() => setShowWastage((v) => !v)}
                aria-expanded={showWastage}
                className="flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left font-sketch text-base font-bold text-ink"
              >
                {t("karigar.wastageTitle")}
                <ChevronDown
                  className={`ml-auto h-5 w-5 transition-transform ${showWastage ? "rotate-180" : ""}`}
                />
              </button>
              {showWastage && (
                <div className="space-y-2 border-t-2 border-dashed border-ink-soft/40 px-4 py-3">
                  {settledWithWastage.length === 0 ? (
                    <p className="font-hand text-base text-ink-soft">{t("karigar.noSettled")}</p>
                  ) : (
                    settledWithWastage.map((s) => (
                      <div key={s.id} className="flex flex-wrap items-center gap-x-3 font-hand text-base text-ink">
                        <span className="font-sketch font-bold">#{s.number}</span>
                        <span>{s.job}</span>
                        <span>
                          {t("karigar.wastageLine", {
                            actual: s.wastageActualPct ?? "",
                            agreed: s.wastageAgreedPct,
                          })}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>

            {/* Language */}
            <div className="flex items-center justify-between gap-2 border-[2px] border-ink-soft/60 bg-white px-4 py-3 sketch-c">
              <span className="font-sketch text-base font-bold text-ink">{t("lang.switch")}</span>
              <LanguageSwitcher />
            </div>

            {/* Check record */}
            <VerifyChain />

            {/* Logout */}
            <SketchButton tone="paper" className="min-h-12 w-full" onClick={onLogout}>
              <span className="inline-flex items-center gap-2">
                <LogOut className="h-5 w-5" />
                {t("action.logout")}
              </span>
            </SketchButton>
          </section>
        )}
      </main>

      {/* Bottom bar: Home, Jobs, Money, Me */}
      <nav
        aria-label={t("shell.sections")}
        className="fixed inset-x-0 bottom-0 z-40 border-t-[2.5px] border-ink bg-paper/95 backdrop-blur-sm"
      >
        <div className="mx-auto grid max-w-lg grid-cols-4 gap-1 px-2 py-1.5">
          {(
            [
              { id: "home", labelKey: "kv.tabHome", icon: <Home className="h-6 w-6" /> },
              { id: "jobs", labelKey: "kv.tabJobs", icon: <ScrollText className="h-6 w-6" /> },
              { id: "money", labelKey: "kv.tabMoney", icon: <Coins className="h-6 w-6" /> },
              { id: "me", labelKey: "kv.tabMe", icon: <User className="h-6 w-6" /> },
            ] as const
          ).map((item) => {
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`flex min-h-12 flex-col items-center justify-center gap-0.5 px-1 py-1 font-sketch text-xs font-bold sketch-c ${
                  active
                    ? "border-[2px] border-ink bg-[var(--marker-yellow)] text-ink"
                    : "text-ink-soft"
                }`}
              >
                {item.icon}
                <span className="leading-none">{t(item.labelKey)}</span>
              </button>
            );
          })}
        </div>
      </nav>

      {/* "Not right?" sheet: Ask for another wastage % / Raise a problem */}
      <Dialog
        open={Boolean(issueSheetSlip)}
        onOpenChange={(open) => {
          if (!open) {
            setIssueSheetSlip(null);
            setIssueSheetMode("menu");
          }
        }}
      >
        <DialogContent className="border-[2.5px] border-ink bg-paper font-hand sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="font-sketch text-2xl font-bold text-ink">
              {t("kv.notRight")}
            </DialogTitle>
          </DialogHeader>
          {issueSheetSlip && issueSheetMode === "menu" && (
            <div className="space-y-3 py-2">
              {issueSheetSlip.status === "ISSUED" && (
                <SketchButton
                  tone="gold"
                  className="min-h-14 w-full text-lg"
                  onClick={() => setIssueSheetMode("wastage")}
                >
                  {t("kv.askWastage")}
                </SketchButton>
              )}
              <SketchButton
                tone="salmon"
                className="min-h-14 w-full text-lg"
                onClick={() => setIssueSheetMode("dispute")}
              >
                {t("kv.raiseProblem")}
              </SketchButton>
            </div>
          )}
          {issueSheetSlip && issueSheetMode === "wastage" && (
            <WastageProposalBox
              slip={issueSheetSlip}
              side="karigar"
              onRefresh={() => {
                setIssueSheetSlip(null);
                onRefresh();
              }}
            />
          )}
          {issueSheetSlip && issueSheetMode === "dispute" && (
            <DisputeBox
              slip={issueSheetSlip}
              side="karigar"
              onRefresh={() => {
                setIssueSheetSlip(null);
                onRefresh();
              }}
            />
          )}
        </DialogContent>
      </Dialog>
      <DemoTour role="karigar" onSwitchRole={onBack} />
    </div>
  );
}
