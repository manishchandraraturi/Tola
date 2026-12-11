"use client";

import * as React from "react";
import { ArrowLeft, ChevronDown, Smartphone, BadgeCheck } from "lucide-react";
import { SketchButton, GoldCoin, DueChip, Stamp, TapChip } from "./sketch";
import {
  fmtDate,
  fmtDateTime,
  fmtRupees,
  type StateResponse,
  type SlipRow,
} from "./types";
import {
  DisputeBox,
  WastageProposalBox,
  PaymentPanel,
  PaymentClockChip,
  useOtpAction,
} from "./slips";
import { useToast } from "@/hooks/use-toast";
import { OfflineBanner } from "./offline-banner";
import { useOnlineStatus } from "@/lib/offline";
import { LanguageSwitcher, useTranslation } from "./language-switcher";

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

// P11-01a: the karigar can ask the server to recompute the ledger hash chain
// from the start and see the same answer the jeweller sees.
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
        className="!px-3 !py-1.5 text-base min-h-12"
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

/**
 * P10-04 (N5b): the karigar's own payout address. Nothing else in the app may
 * guess one from a phone number, so this is the only place it gets set.
 */
function UpiIdForm({ current, onSaved }: { current: string | null; onSaved: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  // Remounted through `key` when the saved value changes, so no sync effect.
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
    <div className="mt-2 border-[2px] border-ink bg-white px-2.5 py-2 sketch-c">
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
        className="mt-1 w-full border-[2px] border-ink bg-paper px-2 py-1.5 font-mono text-base text-ink sketch-c outline-none"
      />
      <div className="mt-1.5 flex flex-wrap items-center gap-2">
        <SketchButton
          tone="green"
          onClick={save}
          disabled={saving || !value.trim()}
          className="min-h-10 !px-3 !py-1 text-base"
        >
          {saving ? t("common.saving") : t("karigar.upiSave")}
        </SketchButton>
        {current ? (
          <span className="font-hand text-base text-ink-soft">{t("karigar.payingTo", { id: current })}</span>
        ) : (
          <span className="font-hand text-base text-marker-red">{t("karigar.noUpi")}</span>
        )}
      </div>
    </div>
  );
}

export default function KarigarView({
  state,
  onRefresh,
  onBack,
  onLogout,
}: {
  state: StateResponse;
  onRefresh: () => void;
  onBack: () => void;
  onLogout: () => void;
}) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [karigarId, setKarigarId] = React.useState(state.karigars[0]?.id ?? "");
  const [passportLink, setPassportLink] = React.useState<string | null>(null);
  // P12-07: history and payout details are secondary. They open on request.
  const [showWastage, setShowWastage] = React.useState(false);
  const [showUpi, setShowUpi] = React.useState(false);
  const me = state.karigars.find((k) => k.id === karigarId) ?? state.karigars[0];
  const mySlips = state.slips.filter((s) => s.karigarId === karigarId);
  const paidTotal = mySlips.reduce((a, s) => a + (s.payment?.amount ?? 0), 0);
  const settledWithWastage = mySlips.filter((s) => s.status === "SETTLED" && s.wastageActualPct !== null);

  // P5-06: the karigar's own record, as a spreadsheet. Built from mySlips only,
  // so a signed-in karigar can never export anyone else's work.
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
    // The BOM keeps the rupee sign readable in Excel.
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

  // P14 / P1-05: the public passport is opt-in. The button asks the server to
  // flip this karigar's consent; the token comes back from the server, so the
  // link is never built from the (enumerable) karigar id. Only delivered-job
  // proof travels — no phone number, jeweller name or money is on that page.
  async function sharePassport() {
    try {
      const data = await post("/api/karigar/passport/toggle");
      if (!data.passportEnabled || !data.passportToken) {
        setPassportLink(null);
        toast({ title: t("passport.off"), description: t("passport.offHint") });
        return;
      }
      const url = `${window.location.origin}/passport/${data.passportToken}`;
      setPassportLink(url);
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

  return (
    <div className="paper-bg flex min-h-screen flex-col font-hand">
      <header className="sticky top-0 z-40 border-b-[2.5px] border-ink bg-paper/95 backdrop-blur-sm">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-3 px-4 py-3">
          <SketchButton tone="paper" onClick={onBack} className="!px-3 !py-1.5 text-base min-h-12">
            <span className="inline-flex items-center gap-1.5">
              <ArrowLeft className="h-4 w-4" /> {t("karigar.back")}
            </span>
          </SketchButton>
          <p className="font-sketch text-xl font-bold text-ink">
            {me?.name ? `${me.name}'s Tola` : t("karigar.title")}
          </p>
          <div className="ml-auto flex flex-wrap items-center gap-2">
            <span className="font-hand text-base text-ink-soft">{t("karigar.viewingAs")}</span>
            <select
              value={karigarId}
              onChange={(e) => setKarigarId(e.target.value)}
              className="border-[2.5px] border-ink bg-white px-2 py-1.5 font-hand text-base text-ink sketch-c outline-none"
            >
              {state.karigars.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.name}
                </option>
              ))}
            </select>
            <SketchButton
              tone="green"
              onClick={sharePassport}
              className="!px-3 !py-1.5 text-base min-h-12"
            >
              {passportLink ? t("passport.turnOff") : t("passport.share")}
            </SketchButton>
            <SketchButton
              tone="paper"
              onClick={downloadRecord}
              disabled={mySlips.length === 0}
              className="!px-3 !py-1.5 text-base min-h-12"
            >
              {t("passport.downloadRecord")}
            </SketchButton>
            <VerifyChain />
            <SketchButton
              tone="paper"
              onClick={onLogout}
              className="!px-3 !py-1.5 text-base min-h-12"
            >
              {t("action.logout")}
            </SketchButton>
            <LanguageSwitcher />
          </div>
        </div>
      </header>

      <OfflineBanner />

      {passportLink && (
        <div className="mx-auto w-full max-w-6xl px-4 pt-3">
          <div className="flex flex-wrap items-center gap-2 border-[2px] border-[var(--green-line)] bg-[var(--green-fill)] px-3 py-2 sketch-c">
            <BadgeCheck className="h-4 w-4 text-[var(--green-ink)]" />
            <p className="font-hand text-base text-ink">{t("passport.public")}</p>
            <code className="break-all font-mono text-base text-ink">{passportLink}</code>
            <p className="ml-auto font-hand text-base text-ink-soft">{t("passport.privacy")}</p>
          </div>
        </div>
      )}

      <main className="mx-auto w-full max-w-lg flex-1 px-4 py-6">
        <div className="phone-frame px-4 pb-6 pt-4">
          <div className="flex items-center gap-2 border-b-2 border-dashed border-ink-soft/40 pb-3">
            <Smartphone className="h-6 w-6 text-ink" />
            <p className="font-sketch text-lg font-bold text-ink">{me?.name}&apos;s Tola</p>
            <GoldCoin label="22K" className="ml-auto h-6 w-10" />
          </div>

          {/* balance — the one number that matters */}
          <div className="mt-4 border-[2.5px] border-ink bg-[var(--marker-yellow-soft)] px-3 py-5 text-center sketch-c">
            <p className="font-hand text-lg text-ink-soft">{t("karigar.balance")}</p>
            <p className="font-sketch text-5xl font-bold text-ink">{me?.goldBalance.toFixed(2)} g</p>
            <p className="font-hand text-base text-ink-soft">{t("karigar.sameNumber")}</p>
          </div>

          {/* the slips: the active one carries the one big action */}
          <p className="mt-6 font-sketch text-lg font-bold tracking-wide text-ink-soft">{t("karigar.mySlips")}</p>
          <div className="mt-2 space-y-3">
            {mySlips.length === 0 && (
              <p className="font-hand text-base text-ink-soft">{t("karigar.noSlips")}</p>
            )}
            {mySlips.map((s) => (
              <MySlipRow key={s.id} slip={s} me={me?.name ?? "Karigar"} onRefresh={onRefresh} />
            ))}
          </div>

          {/* payments */}
          <p className="mt-6 font-sketch text-lg font-bold tracking-wide text-ink-soft">{t("karigar.payments")}</p>
          <div className="mt-2 space-y-2">
            {mySlips.filter((s) => s.payment).length === 0 && (
              <p className="font-hand text-base text-ink-soft">{t("karigar.nothingYet")}</p>
            )}
            {mySlips
              .filter((s) => s.payment)
              .map((s) => (
                <div key={s.id} className="flex items-center gap-2 border-[2px] border-[var(--green-line)] bg-[var(--green-fill)] px-3 py-2 sketch-c">
                  <BadgeCheck className="h-5 w-5 text-[var(--green-ink)]" />
                  <p className="font-hand text-base text-ink">
                    {t("karigar.slipPaid", {
                      number: s.number,
                      amount: fmtRupees(s.payment?.amount ?? 0),
                    })}
                  </p>
                  <p className="ml-auto font-hand text-base text-ink-soft">
                    {s.paidAt ? fmtDateTime(s.paidAt) : ""}
                  </p>
                </div>
              ))}
            <p className="font-hand text-base text-ink-soft">
              {t("karigar.totalReceived", { amount: fmtRupees(paidTotal) })}
            </p>
          </div>

          {/* secondary: hidden behind a button */}
          <button
            type="button"
            onClick={() => setShowWastage((v) => !v)}
            aria-expanded={showWastage}
            className="mt-6 flex min-h-14 w-full items-center gap-2 border-[2.5px] border-ink bg-white px-4 py-3 text-left font-sketch text-lg font-bold text-ink sketch-c"
          >
            {t("karigar.wastageTitle")}
            <ChevronDown
              className={`ml-auto h-5 w-5 shrink-0 transition-transform ${showWastage ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          {showWastage && (
            <div className="mt-2 border-[2px] border-ink-soft/60 bg-white px-4 py-3 sketch-c">
              {settledWithWastage.length === 0 ? (
                <p className="font-hand text-base text-ink-soft">{t("karigar.noSettled")}</p>
              ) : (
                <div className="space-y-2">
                  {settledWithWastage.map((s) => (
                    <div key={s.id} className="flex flex-wrap items-center gap-x-3 font-hand text-base text-ink">
                      <span className="font-sketch font-bold">#{s.number}</span>
                      <span>{s.job}</span>
                      <span>
                        {t("karigar.wastageLine", {
                          actual: s.wastageActualPct ?? "",
                          agreed: s.wastageAgreedPct,
                        })}
                      </span>
                      <span className="ml-auto font-hand text-base text-ink-soft">
                        {fmtDate(s.paidAt ?? s.createdAt)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
              <p className="mt-3 border-t-2 border-dashed border-ink-soft/40 pt-2 font-hand text-base leading-relaxed text-ink-soft">
                {t("karigar.passportNote")}
              </p>
            </div>
          )}

          <button
            type="button"
            onClick={() => setShowUpi((v) => !v)}
            aria-expanded={showUpi}
            className="mt-3 flex min-h-14 w-full items-center gap-2 border-[2.5px] border-ink bg-white px-4 py-3 text-left font-sketch text-lg font-bold text-ink sketch-c"
          >
            {t("karigar.myUpi")}
            <ChevronDown
              className={`ml-auto h-5 w-5 shrink-0 transition-transform ${showUpi ? "rotate-180" : ""}`}
              aria-hidden="true"
            />
          </button>
          {showUpi && (
            <UpiIdForm key={me?.upiId ?? "no-upi"} current={me?.upiId ?? null} onSaved={onRefresh} />
          )}
        </div>
      </main>
    </div>
  );
}

function MySlipRow({
  slip,
  me,
  onRefresh,
}: {
  slip: SlipRow;
  me: string;
  onRefresh: () => void;
}) {
  const { request, dialog, busy } = useOtpAction(onRefresh);
  const { t } = useTranslation();
  // P7-04: my taps are OTP signatures, so they need the server.
  const online = useOnlineStatus();
  const due = new Date(slip.dueDate);
  return (
    <div className="border-[2.5px] border-ink bg-white px-3 py-2.5 sketch-b">
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-sketch font-bold text-ink">#{slip.number}</span>
        <span className="font-hand text-base text-ink">
          {slip.job} · {slip.weightGrams.toFixed(2)} g {slip.purity}
        </span>
        {slip.disputed && (
          <span className="stamp" style={{ background: "var(--salmon-fill)", border: "2px solid var(--marker-red)", color: "var(--ink)" }}>
            {t("slips.dispute")}
          </span>
        )}
        <span className="ml-auto">
          <Stamp status={slip.status} />
        </span>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-2 font-hand text-base text-ink-soft">
        <span>{t("slips.due")}</span>
        <DueChip
          day={fmtDate(slip.dueDate, false)}
          month={due.toLocaleDateString("en-IN", { month: "short" }).toUpperCase()}
          className="scale-90"
        />
        {slip.isWedding && <span className="font-sketch text-base font-bold text-marker-red">{t("karigar.weddingOrder")}</span>}
        {slip.status === "RETURNED" && (
          <span>
            · {t("karigar.wastageLine", { actual: slip.wastageActualPct ?? "", agreed: slip.wastageAgreedPct })}
          </span>
        )}
      </div>

      {slip.status === "ISSUED" && (
        <div className="mt-3 grid gap-2">
          <TapChip label={t("common.jeweller")} checked who="jeweller" />
          <SketchButton
            tone="green"
            className="min-h-16 w-full text-2xl"
            disabled={slip.wastageProposalStatus === "PENDING" || busy || !online}
            onClick={() =>
              request({
                purpose: "confirm",
                targetId: slip.id,
                title: t("otp.signConfirm", { slip: slip.number }),
                success: t("karigar.confirmDone"),
                run: ({ challengeId, otp }) =>
                  post(`/api/slips/${slip.id}/confirm`, { challengeId, code: otp }),
              })
            }
          >
            {t("karigar.tapMe", { name: me.split(" ")[0] })}
          </SketchButton>
        </div>
      )}

      {slip.status === "ISSUED" && !online && (
        <p className="mt-1 font-hand text-base font-bold text-marker-red">
          {t("offline.signature_disabled")}
        </p>
      )}

      {dialog}

      {slip.status === "ISSUED" && (
        <WastageProposalBox slip={slip} side="karigar" onRefresh={onRefresh} compact />
      )}

      {slip.status === "RETURNED" && (
        <div className="mt-3 space-y-2">
          <div className="grid gap-2">
            <TapChip label={t("common.jeweller")} checked={slip.jewellerApproved} who="jeweller" />
            <SketchButton
              tone="green"
              className="min-h-16 w-full text-2xl"
              disabled={slip.karigarApproved || slip.disputed || busy || !online}
              onClick={() =>
                request({
                  purpose: "approve",
                  targetId: slip.id,
                  title: t("otp.signApprove", { slip: slip.number }),
                  success: t("karigar.approveDone"),
                  run: ({ challengeId, otp }) =>
                    post(`/api/slips/${slip.id}/approve`, { challengeId, code: otp }),
                })
              }
            >
              {slip.karigarApproved ? t("common.approved") : t("action.approve")}
            </SketchButton>
          </div>
          {!online && (
            <p className="font-hand text-base font-bold text-marker-red">
              {t("offline.signature_disabled")}
            </p>
          )}
          {dialog}
          {slip.disputed && (
            <p className="font-hand text-base font-bold text-marker-red">
              {t("karigar.approveLocked")}
            </p>
          )}
          <DisputeBox slip={slip} side="karigar" onRefresh={onRefresh} compact />
        </div>
      )}

      {slip.status === "WORKING" && (
        <>
          <p className="mt-1.5 font-hand text-base text-ink-soft">
            {t("karigar.workingNote")}
          </p>
          <DisputeBox slip={slip} side="karigar" onRefresh={onRefresh} compact />
        </>
      )}

      {slip.status === "SETTLED" && (
        <div className="mt-2 space-y-2">
          <div className="flex flex-wrap items-center gap-2">
            <p className="font-hand text-base text-[var(--green-ink)]">
              {t("karigar.makingLine", {
                amount: fmtRupees(slip.payment?.amount ?? slip.makingCharges ?? 0),
                method: slip.payment?.method ?? "UPI",
              })}
            </p>
            <PaymentClockChip slip={slip} className="ml-auto" />
          </div>
          <PaymentPanel slip={slip} side="karigar" onRefresh={onRefresh} compact />
        </div>
      )}
    </div>
  );
}
