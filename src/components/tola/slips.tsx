"use client";

import * as React from "react";
import {
  SketchBox,
  SketchButton,
  TapChip,
  DueChip,
} from "./sketch";
import { ChevronDown } from "lucide-react";
import { StickKarigar } from "./sketch";
import { SlipStepper, WastageMeter } from "./slip-stepper";
import { isNeedsYou, isWithKarigar, isDone } from "./job-tabs";
import { fmtDate, fmtDateTime, fmtRupees, type SlipRow, type SlipStatus } from "./types";
import { useToast } from "@/hooks/use-toast";
import { useOnlineStatus } from "@/lib/offline";

// P5-02: mirrors purityFactor/computeFineWeight in src/lib/tola.ts, which is
// server-only (it pulls in the DB), so the client keeps its own copy.
const PURITY_FACTOR: Record<string, number> = { "24K": 1.0, "22K": 0.916, "18K": 0.75, "14K": 0.585 };
function fineGrams(weightGrams: number, purity: string): number {
  return Math.round(weightGrams * (PURITY_FACTOR[purity] ?? 1.0) * 100) / 100;
}
import { OtpDialog } from "./otp-dialog";
import { useTranslation } from "./language-switcher";

async function post(url: string, body?: unknown) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (res.status === 403) throw new Error("FORBIDDEN_KARIGAR");
    throw new Error(data.error ?? "Something went wrong");
  }
  return data;
}

async function patch(url: string, body: unknown) {
  const res = await fetch(url, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? "Something went wrong");
  return data;
}

/* ================= OTP signature gate ================= */

// Every state-changing slip action carries an OTP signature in the ledger. The
// server issues the challenge, the dialog collects the 6 digits, and only then
// does the action POST — so a tap without a code changes nothing.
export type OtpPurpose = "issue" | "confirm" | "return" | "approve" | "resolve-dispute";

type OtpTask = {
  purpose: OtpPurpose;
  targetId?: string;
  title?: string;
  success: string;
  run: (auth: { challengeId: string; otp: string }) => Promise<unknown>;
};

/** Asks the server for an OTP challenge, then opens the shared OtpDialog. */
export function useOtpAction(onDone: () => void) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [task, setTask] = React.useState<OtpTask | null>(null);
  const [challengeId, setChallengeId] = React.useState<string | null>(null);
  const [demoCode, setDemoCode] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [attempt, setAttempt] = React.useState(0);
  const [busy, setBusy] = React.useState(false);

  async function request(next: OtpTask) {
    setBusy(true);
    setError(null);
    setDemoCode(null);
    try {
      const r = await post("/api/otp/request", {
        purpose: next.purpose,
        targetId: next.targetId,
      });
      const id = String(r.challengeId ?? "");
      if (!id) throw new Error(t("otp.challengeFailed"));
      // OtpDialog reads the challenge id from localStorage.
      try {
        localStorage.setItem("tota_otp_challenge_id", id);
      } catch {
        /* storage blocked — the dialog will say so */
      }
      setChallengeId(id);
      setTask(next);
      setAttempt((n) => n + 1);
      toast({
        title: t("otp.sent"),
        description: t("otp.sentHint"),
      });
      if (process.env.NEXT_PUBLIC_DEMO === "1") {
        // Demo build: show the code beside the dialog so the flow is testable.
        try {
          const inbox = await fetch("/api/notifications").then((res) => res.json());
          const latest = Array.isArray(inbox?.entries) ? inbox.entries[0] : null;
          setDemoCode(String(latest?.text ?? "").match(/\d{6}/)?.[0] ?? null);
        } catch {
          /* the DEMO SMS inbox link inside the dialog still works */
        }
      }
    } catch (e) {
      toast({
        title: t("otp.sendFailed"),
        description: e instanceof Error && e.message ? e.message : t("action.tryAgain"),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  async function verify(auth: { challengeId: string; otp: string }) {
    if (!task) return;
    setBusy(true);
    try {
      await task.run(auth);
      toast({
        title: task.success,
        description: t("common.ledgerEntry"),
      });
      setTask(null);
      setChallengeId(null);
      setDemoCode(null);
      setError(null);
      onDone();
    } catch (e) {
      const rawMsg = e instanceof Error && e.message ? e.message : "";
      const message =
        rawMsg === "FORBIDDEN_KARIGAR" || /^forbidden$/i.test(rawMsg)
          ? t("karigar.notSignedIn")
          : rawMsg || t("action.tryAgain");
      setError(message);
      // Keep the same challenge open so the code can simply be re-entered.
      setAttempt((n) => n + 1);
      toast({ title: t("otp.rejected"), description: message, variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  function close() {
    setTask(null);
    setChallengeId(null);
    setDemoCode(null);
    setError(null);
  }

  const dialog =
    task && challengeId ? (
      <div className="mt-3 space-y-2">
        {error && <p className="font-hand text-base font-bold text-marker-red">{error}</p>}
        {demoCode && (
          <p className="font-hand text-base text-ink-soft">
            {t("otp.demoCode")} <b className="text-ink">{demoCode}</b>
          </p>
        )}
        <OtpDialog
          key={`${challengeId}:${attempt}`}
          open
          purpose={task.purpose}
          targetId={task.targetId}
          title={task.title}
          onClose={close}
          onVerified={verify}
        />
      </div>
    ) : null;

  return { request, dialog, busy };
}

/* ================= P8: customer status link ================= */

/** The shareable path shown to the jeweller; no origin on the server. */
export function customerStatusPath(token: string) {
  return `/status/${token}`;
}

function absoluteCustomerStatusUrl(token: string) {
  return typeof window === "undefined"
    ? customerStatusPath(token)
    : `${window.location.origin}${customerStatusPath(token)}`;
}

export function CustomerShareButtons({
  token,
  slipNumber,
  customerName,
  customerPhone,
}: {
  token: string;
  slipNumber: number;
  customerName?: string | null;
  customerPhone?: string | null;
}) {
  const { toast } = useToast();
  const { t } = useTranslation();

  function copy() {
    const url = absoluteCustomerStatusUrl(token);
    navigator.clipboard
      .writeText(url)
      .then(() =>
        toast({ title: t("customer.linkCopied"), description: t("customer.linkCopiedHint") })
      )
      .catch(() => toast({ title: t("customer.copiedFailed"), description: url, variant: "destructive" }));
  }

  function sendOnWhatsApp() {
    const greeting = customerName
      ? t("customer.waGreetingName", { name: customerName })
      : t("customer.waGreeting");
    const text = `${greeting}${t("customer.waText", {
      number: slipNumber,
      url: absoluteCustomerStatusUrl(token),
    })}`;
    const digits = (customerPhone ?? "").replace(/\D/g, "");
    window.open(`https://wa.me/${digits}?text=${encodeURIComponent(text)}`, "_blank", "noreferrer");
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="sketch-btn px-3 py-1.5 text-base"
        style={{ background: "var(--blue-fill)", borderColor: "var(--blue-line)", color: "var(--blue-ink)" }}
        onClick={copy}
      >
        {t("customers.copy")}
      </button>
      <button
        type="button"
        className="sketch-btn px-3 py-1.5 text-base"
        style={{ background: "var(--green-fill)", borderColor: "var(--green-line)", color: "var(--green-ink)" }}
        onClick={sendOnWhatsApp}
      >
        {t("customers.whatsapp")}
      </button>
    </div>
  );
}

/** Customer name/phone live on the slip; the link itself can be copied here. */
export function CustomerLinkBox({ slip, onRefresh }: { slip: SlipRow; onRefresh: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  const [name, setName] = React.useState(slip.customerName ?? "");
  const [phone, setPhone] = React.useState(slip.customerPhone ?? "");
  const [busy, setBusy] = React.useState(false);

  // P1-06b: the refiner link is a separate token from the customer link, so it
  // can be sent to the refiner without handing over the customer's page.
  function copyRefinerLink() {
    if (!slip.refinerToken) {
      toast({ title: t("customer.refinerNone") });
      return;
    }
    const url = `${window.location.origin}/refiner/${slip.refinerToken}`;
    navigator.clipboard
      .writeText(url)
      .then(() => toast({ title: t("customer.refinerCopied") }))
      .catch(() => toast({ title: t("customer.copiedFailed"), description: url, variant: "destructive" }));
  }

  async function save() {
    setBusy(true);
    try {
      await patch(`/api/slips/${slip.id}`, { customerName: name, customerPhone: phone });
      toast({
        title: t("customer.saved"),
        description: t("customer.savedHint"),
      });
      onRefresh();
    } catch (e) {
      toast({
        title: t("customer.saveFailed"),
        description: e instanceof Error && e.message ? e.message : t("action.tryAgain"),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SketchBox tone="yellow" variant="d" className="px-4 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-sketch font-bold text-ink">{t("customer.title")}</p>
        <span
          className="stamp ml-auto"
          style={{ background: "#fff", border: "2px solid var(--ink)", color: "var(--ink)" }}
        >
          {t("customer.badge")}
        </span>
      </div>
      <p className="mt-1 font-hand text-base text-ink">{t("customer.intro")}</p>
      <div className="mt-3 grid gap-3 sm:grid-cols-2">
        <label className="font-sketch text-base font-bold text-ink">
          {t("customer.name")}
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Ananya Rao"
            className="mt-1 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
          />
        </label>
        <label className="font-sketch text-base font-bold text-ink">
          {t("customer.phone")}
          <input
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            inputMode="tel"
            placeholder="+91 90080 22114"
            className="mt-1 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
          />
        </label>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <SketchButton tone="green" className="px-3 py-1.5" disabled={busy} onClick={save}>
          {t("customer.save")}
        </SketchButton>
        {slip.publicToken ? (
          <CustomerShareButtons
            token={slip.publicToken}
            slipNumber={slip.number}
            customerName={slip.customerName}
            customerPhone={slip.customerPhone}
          />
        ) : (
          <span className="font-hand text-base text-ink-soft">{t("customer.noLink")}</span>
        )}
        <SketchButton tone="paper" className="px-3 py-1.5 text-base" onClick={copyRefinerLink}>
          {t("customer.copyRefiner")}
        </SketchButton>
      </div>
      {slip.publicToken && (
        <p className="mt-2 truncate font-mono text-base text-ink-soft">
          {customerStatusPath(slip.publicToken)}
        </p>
      )}
    </SketchBox>
  );
}

/* ================= Slips list ================= */

export function SlipsPanel({
  slips,
  selectedId,
  onSelect,
  onRefresh,
  defaultFilter,
  onGiveGold,
}: {
  slips: SlipRow[];
  selectedId: string | null;
  onSelect: (id: string | null) => void;
  onRefresh: () => void;
  defaultFilter?: "ALL" | SlipStatus | "NEEDS" | "DUE";
  onGiveGold?: () => void;
}) {
  const { t } = useTranslation();
  const needsSlips = React.useMemo(() => slips.filter(isNeedsYou), [slips]);
  const withKarigarSlips = React.useMemo(() => slips.filter(isWithKarigar), [slips]);
  const doneSlips = React.useMemo(() => slips.filter(isDone), [slips]);

  type JobTab = "NEEDS" | "WITH_KARIGAR" | "DONE";
  const [jobTab, setJobTab] = React.useState<JobTab>(() => {
    if (defaultFilter === "DUE") return "WITH_KARIGAR";
    if (defaultFilter === "SETTLED") return "DONE";
    if (defaultFilter === "NEEDS") return "NEEDS";
    return needsSlips.length > 0 ? "NEEDS" : "WITH_KARIGAR";
  });
  const [dueOnly, setDueOnly] = React.useState(defaultFilter === "DUE");
  const [showAllDone, setShowAllDone] = React.useState(false);

  const dueSoon = (s: SlipRow) => {
    const d = new Date(s.dueDate);
    const now = new Date();
    const diff = (d.getTime() - now.getTime()) / (1000 * 60 * 60 * 24);
    return diff >= 0 && diff <= 7;
  };

  const visibleSlips = React.useMemo(() => {
    if (jobTab === "DONE") {
      return showAllDone ? doneSlips : doneSlips.slice(0, 5);
    }
    const base = jobTab === "NEEDS" ? needsSlips : withKarigarSlips;
    return dueOnly ? base.filter(dueSoon) : base;
  }, [jobTab, showAllDone, doneSlips, needsSlips, withKarigarSlips, dueOnly]);

  const selected = slips.find((s) => s.id === selectedId) ?? null;

  return (
    <div className="grid gap-5 lg:grid-cols-[1.05fr_1fr]">
      <div className={selected ? "hidden lg:block" : "block"}>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setJobTab("NEEDS");
              setDueOnly(false);
            }}
            className={`min-h-12 border-[2.5px] px-4 py-2 font-sketch text-base font-bold transition-all sketch-c ${
              jobTab === "NEEDS"
                ? "border-ink bg-[var(--orange-fill)] text-ink"
                : "border-ink-soft/60 bg-white text-ink-soft hover:border-ink"
            }`}
          >
            {t("jobs.tabNeeds")} ({needsSlips.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setJobTab("WITH_KARIGAR");
              setDueOnly(false);
            }}
            className={`min-h-12 border-[2.5px] px-4 py-2 font-sketch text-base font-bold transition-all sketch-c ${
              jobTab === "WITH_KARIGAR"
                ? "border-ink bg-[var(--marker-yellow)] text-ink"
                : "border-ink-soft/60 bg-white text-ink-soft hover:border-ink"
            }`}
          >
            {t("jobs.tabWithKarigar")} ({withKarigarSlips.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setJobTab("DONE");
              setDueOnly(false);
            }}
            className={`min-h-12 border-[2.5px] px-4 py-2 font-sketch text-base font-bold transition-all sketch-c ${
              jobTab === "DONE"
                ? "border-ink bg-[var(--green-fill)] text-ink"
                : "border-ink-soft/60 bg-white text-ink-soft hover:border-ink"
            }`}
          >
            {t("jobs.tabDone", { count: doneSlips.length })}
          </button>
        </div>

        {dueOnly && jobTab !== "DONE" && (
          <div className="mt-2 flex items-center gap-2">
            <span className="font-hand text-base text-ink-soft">{t("home.tileDue")}</span>
            <button
              type="button"
              onClick={() => setDueOnly(false)}
              className="min-h-10 font-hand text-base text-[var(--blue-ink)] underline"
            >
              {t("slips.filterAll")}
            </button>
          </div>
        )}

        <div className="tola-scroll mt-4 space-y-3 lg:max-h-[72vh] lg:overflow-y-auto lg:pr-1">
          {visibleSlips.length === 0 && (
            <SketchBox tone="paper" variant="c" className="flex flex-col items-center gap-3 px-6 py-8 text-center">
              <img
                src={`/doodles/${jobTab === "NEEDS" ? "shield" : jobTab === "WITH_KARIGAR" ? "hammer" : "coins"}.png`}
                alt=""
                className="h-16 w-16 object-contain"
              />
              <p className="font-hand text-lg text-ink">
                {jobTab === "NEEDS"
                  ? t("jobs.emptyNeeds")
                  : jobTab === "WITH_KARIGAR"
                    ? t("jobs.emptyWithKarigar")
                    : t("jobs.emptyDone")}
              </p>
              <SketchButton
                tone="gold"
                className="min-h-12"
                onClick={() => {
                  if (jobTab === "WITH_KARIGAR" && onGiveGold) {
                    onGiveGold();
                  } else {
                    setJobTab("WITH_KARIGAR");
                    setDueOnly(false);
                  }
                }}
              >
                {jobTab === "NEEDS"
                  ? t("jobs.emptyNeedsBtn")
                  : jobTab === "WITH_KARIGAR"
                    ? t("jobs.emptyWithKarigarBtn")
                    : t("jobs.emptyDoneBtn")}
              </SketchButton>
            </SketchBox>
          )}

          {visibleSlips.map((s, i) => (
            <button key={s.id} onClick={() => onSelect(s.id)} className="block min-h-12 w-full text-left">
              <SketchBox
                tone={s.id === selectedId ? "yellow" : "white"}
                variant={(["a", "b", "c", "d"] as const)[i % 4]}
                className={`px-4 py-3 transition-transform ${s.id === selectedId ? "ring-2 ring-[var(--gold-deep)]" : "hover:-translate-y-0.5"}`}
              >
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-sketch text-lg font-bold text-ink">{s.job}</span>
                      <span className="font-hand text-base text-ink-soft">#{s.number}</span>
                      {s.isWedding && (
                        <span
                          className="stamp"
                          style={{ background: "var(--salmon-fill)", border: "2px solid var(--marker-red)", color: "var(--marker-red)" }}
                        >
                          {t("slips.wedding")}
                        </span>
                      )}
                      {s.disputed && (
                        <span
                          className="stamp"
                          style={{ background: "var(--salmon-fill)", border: "2px solid var(--marker-red)", color: "var(--ink)" }}
                        >
                          {t("slips.dispute")}
                        </span>
                      )}
                    </div>
                    <p className="mt-0.5 font-hand text-base text-ink-soft">{s.karigarName}</p>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    <span className="font-sketch text-2xl font-bold text-ink">
                      {s.weightGrams.toFixed(1)}g
                    </span>
                    <DueChip
                      day={fmtDate(s.dueDate, false)}
                      month={new Date(s.dueDate).toLocaleDateString("en-IN", { month: "short" }).toUpperCase()}
                    />
                  </div>
                </div>

                <SlipStepper slip={s} compact className="mt-3" />
              </SketchBox>
            </button>
          ))}

          {jobTab === "DONE" && !showAllDone && doneSlips.length > 5 && (
            <SketchButton
              tone="paper"
              className="min-h-12 w-full"
              onClick={() => setShowAllDone(true)}
            >
              {t("jobs.seeAll", { count: doneSlips.length })}
            </SketchButton>
          )}
        </div>
      </div>

      <div className={selected ? "block" : "hidden lg:block"}>
        {selected ? (
          <div className="space-y-3">
            <button
              type="button"
              onClick={() => onSelect(null)}
              className="flex min-h-12 items-center gap-1.5 font-sketch text-base font-bold text-[var(--blue-ink)] underline lg:hidden"
            >
              {t("jobs.backToList")}
            </button>
            <SlipDetail slip={selected} onRefresh={onRefresh} />
          </div>
        ) : (
          <SketchBox tone="paper" variant="c" className="flex h-full min-h-40 flex-col items-center justify-center gap-2 px-6 py-10 text-center">
            <StickKarigar className="h-24 w-16 opacity-70" mood="happy" />
            <p className="font-hand text-lg text-ink-soft">
              {t("slips.pick")}
            </p>
          </SketchBox>
        )}
      </div>
    </div>
  );
}

/* ================= Dispute (both sides) ================= */

// The flag-dispute box lives on RETURNED slips for both sides. An open dispute
// writes a DISPUTE ledger entry and blocks settlement until it is resolved.
export function DisputeBox({
  slip,
  side,
  onRefresh,
  compact = false,
}: {
  slip: SlipRow;
  side: "jeweller" | "karigar";
  onRefresh: () => void;
  compact?: boolean;
}) {
  const [note, setNote] = React.useState("");
  const { request, dialog, busy } = useOtpAction(onRefresh);
  const { t } = useTranslation();

  const iOpened = slip.disputeOpenedBy === side;

  async function act(action: "open" | "note" | "resolve" | "withdraw") {
    await request({
      purpose: "resolve-dispute",
      targetId: slip.id,
      title:
        action === "resolve"
          ? t("dispute.signResolve", { number: slip.number })
          : t("dispute.signStep", { number: slip.number }),
      success:
        action === "withdraw"
          ? t("dispute.withdrawn")
          : action === "resolve"
            ? t("dispute.resolved")
            : action === "note"
              ? t("dispute.joined")
              : t("dispute.flagged"),
      run: async ({ challengeId, otp }) => {
        await post(`/api/slips/${slip.id}/dispute`, {
          side,
          note,
          action,
          challengeId,
          code: otp,
        });
        setNote("");
      },
    });
  }

  const inputCls = compact
    ? "mt-1 w-full border-[2px] border-ink-soft bg-white px-2 py-1 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
    : "mt-1 w-full border-[2.5px] border-ink-soft bg-white px-3 py-2 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]";

  if (!slip.disputed) {
    return (
      <div className={`border-[2.5px] border-dashed border-ink-soft/60 bg-white ${compact ? "px-2.5 py-2" : "px-4 py-3"} sketch-c`}>
        <p className={`font-hand text-ink-soft ${compact ? "text-base" : "text-base"}`}>
          {t("dispute.flagIntro")}
        </p>
        <input
          value={note}
          onChange={(e) => setNote(e.target.value)}
          placeholder={t("dispute.notePlaceholder")}
          className={inputCls}
        />
        <SketchButton tone="salmon" className="mt-2 !py-1 text-base" disabled={busy} onClick={() => act("open")}>
          {t("dispute.flag")}
        </SketchButton>
        {dialog}
      </div>
    );
  }

  return (
    <SketchBox tone="salmon" variant={compact ? "c" : "b"} className={compact ? "px-2.5 py-2" : "px-4 py-3"}>
      <p className={`font-sketch font-bold ${compact ? "text-base" : "text-base"} text-ink`}>
        {t("dispute.open")}
      </p>
      {slip.disputeNote && (
        <div className={`mt-1 whitespace-pre-line border-l-4 border-[var(--marker-red)] bg-white/70 px-2 py-1 font-hand text-ink ${compact ? "text-base" : "text-base"}`}>
          {slip.disputeNote}
        </div>
      )}
      <input
        value={note}
        onChange={(e) => setNote(e.target.value)}
        placeholder={t("dispute.addNotePlaceholder")}
        className={inputCls}
      />
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <SketchButton tone="salmon" className="!py-1 text-base" disabled={busy || !note.trim()} onClick={() => act("note")}>
          {t("dispute.addSide")}
        </SketchButton>
        {iOpened ? (
          <SketchButton tone="green" className="!py-1 text-base" disabled={busy} onClick={() => act("withdraw")}>
            {t("dispute.withdraw")}
          </SketchButton>
        ) : (
          <SketchButton tone="green" className="!py-1 text-base" disabled={busy} onClick={() => act("resolve")}>
            {t("dispute.resolve")}
          </SketchButton>
        )}
      </div>
      <p className={`mt-1.5 font-hand text-ink-soft ${compact ? "text-base" : "text-base"}`}>
        {iOpened ? t("dispute.openedByMe") : t("dispute.openedByOther")}
      </p>
      {dialog}
    </SketchBox>
  );
}

/* ================= Wastage counter-proposal (P4) ================= */

// On an ISSUED slip the karigar may propose a different wastage % with a short
// note. The jeweller accepts (which updates the agreed %) or declines. While it
// is PENDING the karigar's confirm tap stays blocked.
export function WastageProposalBox({
  slip,
  side,
  onRefresh,
  compact = false,
}: {
  slip: SlipRow;
  side: "jeweller" | "karigar";
  onRefresh: () => void;
  compact?: boolean;
}) {
  const [pct, setPct] = React.useState("");
  const [note, setNote] = React.useState("");
  const { request, dialog, busy } = useOtpAction(onRefresh);
  const { t } = useTranslation();
  const pending = slip.wastageProposalStatus === "PENDING";

  const inputCls = compact
    ? "border-[2px] border-ink-soft bg-white px-2 py-1 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
    : "border-[2.5px] border-ink-soft bg-white px-3 py-2 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]";

  async function run(body: Record<string, unknown>, done: string) {
    await request({
      purpose: "approve",
      targetId: slip.id,
      title: t("wastage.sign", { number: slip.number }),
      success: done,
      run: async ({ challengeId, otp }) => {
        await post(`/api/slips/${slip.id}/wastage-proposal`, {
          ...body,
          challengeId,
          code: otp,
        });
        setPct("");
        setNote("");
      },
    });
  }

  if (side === "karigar") {
    if (pending) {
      return (
        <div className="mt-2 border-[2px] border-[var(--blue-line)] bg-[var(--blue-fill)] px-2.5 py-1.5 sketch-c">
          <p className="font-hand text-base text-ink">
            {t("wastage.pendingKarigar", { pct: slip.wastageProposedPct ?? "" })}
          </p>
          {slip.wastageProposalNote && (
            <p className="mt-0.5 font-hand text-base text-ink-soft">“{slip.wastageProposalNote}”</p>
          )}
        </div>
      );
    }
    return (
      <div className="mt-2 border-[2.5px] border-dashed border-ink-soft/60 bg-white px-2.5 py-2 sketch-c">
        <p className="font-hand text-base text-ink-soft">
          {t("wastage.offer", { pct: slip.wastageAgreedPct })}{" "}
          {t("wastage.offerCta")}
        </p>
        <div className="mt-1 flex flex-wrap items-center gap-2">
          <input
            value={pct}
            onChange={(e) => setPct(e.target.value)}
            inputMode="decimal"
            placeholder={t("wastage.pctPlaceholder")}
            className={`w-20 ${inputCls}`}
          />
          <input
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={t("wastage.notePlaceholder")}
            className={`min-w-0 flex-1 ${inputCls}`}
          />
          <SketchButton
            tone="blue"
            className="!py-1 text-base"
            disabled={busy || !pct.trim()}
            onClick={() => run({ action: "propose", pct: parseFloat(pct), note }, t("wastage.sent"))}
          >
            {t("wastage.propose")}
          </SketchButton>
        </div>
        {slip.wastageProposalStatus && slip.wastageProposalStatus !== "PENDING" && (
          <p className="mt-1 font-hand text-base text-ink-soft">
            {t("wastage.last", { status: slip.wastageProposalStatus.toLowerCase() })}
          </p>
        )}
        {dialog}
      </div>
    );
  }

  if (!pending) {
    return (
      <div className="border-[2px] border-dashed border-ink-soft/60 bg-white px-3 py-2 sketch-c">
        <p className="font-hand text-base text-ink-soft">{t("wastage.none")}</p>
      </div>
    );
  }

  return (
    <SketchBox tone="blue" variant="b" className="px-3 py-2">
      <p className="font-sketch text-base font-bold text-ink">
        {t("wastage.title", {
          pct: slip.wastageProposedPct ?? "",
          agreed: slip.wastageAgreedPct,
        })}
      </p>
      {slip.wastageProposalNote && (
        <p className="mt-0.5 font-hand text-base text-ink">“{slip.wastageProposalNote}”</p>
      )}
      <div className="mt-2 flex flex-wrap gap-2">
        <SketchButton tone="green" className="!py-1 text-base" disabled={busy} onClick={() => run({ action: "accept", side: "jeweller" }, t("wastage.accepted"))}>
          {t("wastage.accept")}
        </SketchButton>
        <SketchButton tone="salmon" className="!py-1 text-base" disabled={busy} onClick={() => run({ action: "decline", side: "jeweller" }, t("wastage.declined"))}>
          {t("wastage.decline")}
        </SketchButton>
      </div>
      {dialog}
    </SketchBox>
  );
}

/* ================= Payment clock & panel (P6) ================= */

// A ticking chip that turns red once the 24h payment clock is past due.
export function PaymentClockChip({ slip, className = "" }: { slip: SlipRow; className?: string }) {
  const { t } = useTranslation();
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);

  if (slip.status !== "SETTLED" || !slip.payDueAt) return null;
  const status = slip.payment?.status ?? "PENDING";
  if (status === "PAID") {
    return (
      <span
        className={`stamp ${className}`}
        style={{ background: "var(--green-fill)", border: "2px solid var(--green-line)", color: "var(--green-ink)" }}
      >
        {t("payment.paid")}
      </span>
    );
  }

  const msLeft = new Date(slip.payDueAt).getTime() - now;
  const overdue = msLeft < 0;
  const mins = Math.floor(Math.abs(msLeft) / 60000);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const d = h >= 24 ? `${Math.floor(h / 24)}d ${h % 24}h` : h ? `${h}h ${m}m` : `${m}m`;
  return (
    <span
      className={`stamp ${className}`}
      title={
        overdue
          ? t("payment.clockOverdue", { time: d })
          : t("payment.clockLeft", { time: d })
      }
      style={{
        background: overdue ? "var(--salmon-fill)" : "var(--marker-yellow-soft)",
        border: `2px solid ${overdue ? "var(--marker-red)" : "#B99420"}`,
        color: "var(--ink)",
      }}
    >
      {overdue ? t("payment.overdue", { time: d }) : t("payment.toPay", { time: d })}
    </span>
  );
}

// The settlement panel: a real UPI deep link + QR for the jeweller, and an
// OTP-confirmed "I received it" for the karigar. Tola never moves money.
export function PaymentPanel({
  slip,
  side,
  onRefresh,
  compact = false,
}: {
  slip: SlipRow;
  side: "jeweller" | "karigar";
  onRefresh: () => void;
  compact?: boolean;
}) {
  const { toast } = useToast();
  const { t } = useTranslation();
  // P7-04: an OTP signature needs the server. Offline, the buttons are locked
  // rather than queued — a signature is never replayed from the queue.
  const online = useOnlineStatus();
  const [busy, setBusy] = React.useState(false);
  const [qr, setQr] = React.useState<string | null>(null);
  const [upiRef, setUpiRef] = React.useState("");
  const [challengeId, setChallengeId] = React.useState<string | null>(null);
  const [demoCode, setDemoCode] = React.useState<string | null>(null);
  const [code, setCode] = React.useState("");

  const payment = slip.payment;
  const upiLink = payment?.upiLink ?? null;

  React.useEffect(() => {
    let cancelled = false;
    if (!upiLink) return;
    (async () => {
      try {
        const mod = await import("qrcode");
        const toDataURL =
          (mod as unknown as { toDataURL?: (t: string, o?: object) => Promise<string> }).toDataURL ??
          (mod as unknown as { default?: { toDataURL: (t: string, o?: object) => Promise<string> } })
            .default?.toDataURL;
        if (!toDataURL) return;
        const url = await toDataURL(upiLink, { margin: 1, width: 180 });
        if (!cancelled) setQr(url);
      } catch {
        if (!cancelled) setQr(null);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [upiLink]);

  if (!payment) {
    return (
      <p className="font-hand text-base text-ink-soft">{t("payment.none")}</p>
    );
  }

  const pay = payment;
  const paid = pay.status === "PAID";
  const stage2Done = Boolean(pay.upiRef) || paid;
  const isDemo = process.env.NEXT_PUBLIC_DEMO === "1";

  async function recordPay() {
    setBusy(true);
    try {
      await post(`/api/payments/${pay.id}/pay`, { upiRef });
      toast({ title: t("payment.receivedBy"), description: t("payment.refSaved", { ref: upiRef, name: slip.karigarName }) });
      setUpiRef("");
      onRefresh();
    } catch (e) {
      toast({ title: t("payment.saveRefFailed"), description: e instanceof Error && e.message ? e.message : t("action.tryAgain"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function requestOtp() {
    setBusy(true);
    try {
      const r = await post(`/api/payments/${pay.id}/confirm`, { action: "request" });
      setChallengeId(r.challengeId);
      setDemoCode(r.demoCode ?? null);
      toast({ title: t("otp.sent"), description: t("otp.sentHint") });
    } catch (e) {
      toast({ title: t("payment.otpSendFailed"), description: e instanceof Error && e.message ? e.message : t("action.tryAgain"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  async function confirmOtp() {
    setBusy(true);
    try {
      await post(`/api/payments/${pay.id}/confirm`, { challengeId, code });
      toast({ title: t("payment.received"), description: t("payment.receivedHint") });
      setCode("");
      setChallengeId(null);
      setDemoCode(null);
      onRefresh();
    } catch (e) {
      toast({ title: t("payment.confirmFailed"), description: e instanceof Error && e.message ? e.message : t("action.tryAgain"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const inputCls = compact
    ? "border-[2px] border-ink-soft bg-white px-2 py-1 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
    : "border-[2.5px] border-ink-soft bg-white px-3 py-2 font-hand text-base text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]";

  return (
    <div className={compact ? "space-y-2.5" : "space-y-3"}>
      {/* 3-dot progress row */}
      <div className="flex items-center gap-2">
        {[
          { num: 1, done: true },
          { num: 2, done: stage2Done },
          { num: 3, done: paid },
        ].map((dot, idx) => (
          <React.Fragment key={dot.num}>
            <span
              className={`flex h-7 w-7 items-center justify-center rounded-full border-[2px] font-sketch text-xs font-bold ${
                dot.done
                  ? "border-[var(--green-line)] bg-[var(--green-fill)] text-[var(--green-ink)]"
                  : "border-ink-soft/60 bg-white text-ink-soft"
              }`}
            >
              {dot.done ? "✓" : dot.num}
            </span>
            {idx < 2 && (
              <span
                aria-hidden="true"
                className={`h-[2px] flex-1 ${dot.done ? "bg-[var(--green-line)]" : "bg-ink-soft/30"}`}
              />
            )}
          </React.Fragment>
        ))}
      </div>

      {/* Stage 1 — Settlement started */}
      <div className="border-[2px] border-ink-soft/50 bg-white px-3 py-2.5 sketch-c space-y-1.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-sketch text-sm font-bold text-ink">1. {t("payment.stage1")}</p>
          <PaymentClockChip slip={slip} />
        </div>
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="font-sketch text-2xl font-bold text-ink">
            {fmtRupees(payment.amount)}
          </span>
          <span className="font-hand text-base text-ink-soft">
            {t("payment.owedTo", { name: slip.karigarName })}
          </span>
        </div>
        <a
          href={`/statement/${slip.id}`}
          target="_blank"
          rel="noreferrer"
          className="inline-block font-hand text-sm text-[var(--blue-ink)] underline"
        >
          {t("payment.statementLink")}
        </a>
      </div>

      {/* Stage 2 — Payment made */}
      <div className="border-[2px] border-ink-soft/50 bg-white px-3 py-2.5 sketch-c space-y-2">
        <p className="font-sketch text-sm font-bold text-ink">2. {t("payment.stage2")}</p>

        {side === "jeweller" ? (
          paid ? (
            <p className="font-hand text-base text-ink">
              {payment.upiRef
                ? t("payment.refSaved", { ref: payment.upiRef, name: slip.karigarName })
                : t("payment.receivedBy")}
            </p>
          ) : (
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                {upiLink ? (
                  <a
                    href={upiLink}
                    data-tour="pay-now"
                    className="sketch-btn inline-flex min-h-12 items-center justify-center border-[2.5px] border-ink bg-[var(--gold)] px-4 py-2 font-sketch text-lg font-bold text-ink"
                  >
                    {t("detail.payNow")} · {fmtRupees(payment.amount)}
                  </a>
                ) : (
                  <p className="font-hand text-base text-[var(--red-ink)]">
                    {t("detail.askUpi")}
                  </p>
                )}
                {qr && (
                  <img
                    src={qr}
                    alt={t("payment.qrAlt")}
                    className="h-[90px] w-[90px] border-[2px] border-ink bg-white p-1 sketch-c"
                  />
                )}
              </div>

              <label className="block font-sketch text-sm font-bold text-ink">
                {t("payment.ref12Label")}
                <div className="mt-1 flex flex-wrap items-center gap-2">
                  <input
                    value={upiRef}
                    onChange={(e) => setUpiRef(e.target.value.replace(/\D/g, "").slice(0, 12))}
                    inputMode="numeric"
                    placeholder={t("payment.ref12Label")}
                    className={`w-48 ${inputCls}`}
                  />
                  <SketchButton
                    tone="green"
                    className="min-h-12 !py-1.5 text-base"
                    disabled={busy || upiRef.length !== 12 || !online}
                    onClick={recordPay}
                  >
                    {t("payment.saveRefBtn")}
                  </SketchButton>
                </div>
              </label>

              {payment.upiRef && (
                <p className="font-hand text-base text-ink-soft">
                  {t("payment.refSaved", { ref: payment.upiRef, name: slip.karigarName })}
                </p>
              )}
            </div>
          )
        ) : (
          <p className="font-hand text-base text-ink">
            {payment.upiRef
              ? t("payment.jewellerRef", { ref: payment.upiRef })
              : t("payment.waitingJeweller")}
          </p>
        )}

        <p className="font-hand text-sm text-ink-soft">{t("payment.noMoneyMoved")}</p>
      </div>

      {/* Stage 3 — Receipt confirmed */}
      <div className="border-[2px] border-ink-soft/50 bg-white px-3 py-2.5 sketch-c space-y-2">
        <p className="font-sketch text-sm font-bold text-ink">3. {t("payment.stage3")}</p>

        {paid ? (
          <div className="border-[2px] border-[var(--green-line)] bg-[var(--green-fill)] px-2.5 py-1.5 sketch-c">
            <p className="font-hand text-base text-ink">
              {t("payment.receivedBy")}
              {payment.upiRef ? t("payment.receivedRef", { ref: payment.upiRef }) : ""}
              {payment.paidConfirmedAt
                ? t("payment.confirmedAt", { at: fmtDateTime(payment.paidConfirmedAt) })
                : ""}
            </p>
          </div>
        ) : side === "jeweller" ? (
          <p className="font-hand text-base text-ink-soft">{t("payment.stage3Body")}</p>
        ) : (
          <div className="space-y-2">
            {challengeId ? (
              <div className="flex flex-wrap items-center gap-2">
                <input
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                  inputMode="numeric"
                  placeholder={t("otp.enter")}
                  className={`w-28 ${inputCls}`}
                />
                <SketchButton
                  tone="green"
                  className="min-h-12 !py-1 text-base"
                  disabled={busy || code.length !== 6 || !online}
                  onClick={confirmOtp}
                >
                  {t("otp.confirmReceipt")}
                </SketchButton>
                {demoCode && (
                  <span className="font-hand text-base text-ink-soft">
                    {t("otp.demoCode")} {demoCode}
                  </span>
                )}
              </div>
            ) : (
              <SketchButton
                tone="green"
                className="min-h-12 !py-1.5 text-base"
                disabled={busy || !payment.upiRef || !online}
                onClick={requestOtp}
              >
                {t("otp.received")}
              </SketchButton>
            )}
          </div>
        )}

        {!online && (
          <p className="font-hand text-base text-marker-red">{t("offline.signature_disabled")}</p>
        )}
      </div>

      {isDemo && (
        <div className="border-[2px] border-[#B99420] bg-[var(--marker-yellow-soft)] px-3 py-2 sketch-c">
          <p className="font-hand text-sm font-bold text-ink">{t("goldie.paymentDemoNote")}</p>
        </div>
      )}
    </div>
  );
}

/* ================= Slip detail with the whole flow ================= */

// P11-01a: a settled slip carries a signed receipt. The signature seals the
// current ledger head, so the JSON the user downloads can be checked later
// against the same secret — and it is fetched from the server, not rebuilt in
// the browser.
function SignedReceiptBox({ slip }: { slip: SlipRow }) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const [busy, setBusy] = React.useState(false);
  const [info, setInfo] = React.useState<null | {
    headSeq: number | null;
    verified: boolean;
  }>(null);

  async function download() {
    setBusy(true);
    try {
      const res = await fetch(`/api/slips/${slip.id}/receipt`, { cache: "no-store" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error ?? "");
      }
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `slip-${slip.number}-receipt.json`;
      a.click();
      URL.revokeObjectURL(url);
      const head = data as { receipt?: { headSeq?: number | null }; verified?: boolean };
      setInfo({ headSeq: head.receipt?.headSeq ?? null, verified: Boolean(head.verified) });
    } catch (e) {
      toast({
        title: t("receipt.fetchFailed"),
        description: e instanceof Error && e.message ? e.message : t("action.tryAgain"),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  return (
    <SketchBox tone="green" variant="a" className="px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-sketch text-lg font-bold text-[var(--green-ink)]">
          {t("receipt.title")}
        </p>
        <SketchButton
          tone="green"
          className="ml-auto !py-1.5 text-base"
          disabled={busy}
          onClick={download}
        >
          {t("receipt.download")}
        </SketchButton>
      </div>
      {info && (
        <p className="mt-1 font-hand text-base text-ink">
          {info.verified ? t("receipt.verify") : null}
          {info.headSeq !== null ? ` · #${info.headSeq}` : null}
        </p>
      )}
    </SketchBox>
  );
}

function DetailAccordion({
  title,
  badge,
  children,
}: {
  title: string;
  badge?: React.ReactNode;
  children: React.ReactNode;
}) {
  const [open, setOpen] = React.useState(false);
  return (
    <div className="border-[2px] border-ink-soft/60 bg-white sketch-c">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        className="flex min-h-12 w-full items-center gap-2 px-4 py-3 text-left font-sketch text-base font-bold text-ink"
      >
        <span>{title}</span>
        {badge}
        <ChevronDown
          className={`ml-auto h-5 w-5 shrink-0 transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        />
      </button>
      {open && (
        <div className="border-t-2 border-dashed border-ink-soft/40 px-4 py-3">
          {children}
        </div>
      )}
    </div>
  );
}

export function SlipDetail({ slip, onRefresh }: { slip: SlipRow; onRefresh: () => void }) {
  const { toast } = useToast();
  const { t } = useTranslation();
  // P7-04: approval, confirmation and payment are OTP signatures — online only.
  const online = useOnlineStatus();
  const [busy, setBusy] = React.useState(false);
  const { request: requestOtp, dialog: otpDialog, busy: otpBusy } = useOtpAction(onRefresh);
  const [piece, setPiece] = React.useState("");
  const [scrap, setScrap] = React.useState("");
  const [statement, setStatement] = React.useState<null | {
    lines: string[];
    // P10-04b: null when the karigar has not set a UPI id — never a guessed one.
    upiLink: string | null;
    clockStartedAt: string;
    waitingFor: string[];
    receipt?: { slipNumber: number; headSeq: number; headHash: string; issuedAt: string };
    signature?: string;
    slipNumber?: number;
    generatedAt?: string;
    summary?: string;
    summarySource?: string;
  }>(null);

  const wastagePreview =
    slip.status === "ISSUED" || slip.status === "WORKING"
      ? (() => {
          const p = parseFloat(piece);
          const sc = parseFloat(scrap);
          if (!isFinite(p) || p <= 0 || !isFinite(sc) || sc < 0) return null;
          if (p + sc > slip.weightGrams) return null;
          return Math.round(((slip.weightGrams - p - sc) / slip.weightGrams) * 10000) / 100;
        })()
      : null;

  async function run(fn: () => Promise<void>, done: string) {
    setBusy(true);
    try {
      await fn();
      toast({ title: done, description: t("common.ledgerEntry") });
      onRefresh();
    } catch (e) {
      toast({ title: t("slip.actionFailed"), description: e instanceof Error && e.message ? e.message : t("action.tryAgain"), variant: "destructive" });
    } finally {
      setBusy(false);
    }
  }

  const jewellerDone =
    slip.jewellerApproved ||
    slip.status === "WORKING" ||
    slip.status === "RETURNED" ||
    slip.status === "SETTLED";
  const karigarDone =
    slip.karigarApproved ||
    slip.status === "WORKING" ||
    slip.status === "RETURNED" ||
    slip.status === "SETTLED";

  return (
    <div className="space-y-4">
      {/* Top summary + large picture stepper */}
      <SketchBox tone="white" variant="b" className="px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="font-sketch text-2xl font-bold text-ink">{slip.job}</h3>
              <span className="font-hand text-base text-ink-soft">#{slip.number}</span>
              {slip.isWedding && (
                <span
                  className="stamp"
                  style={{ background: "var(--salmon-fill)", border: "2px solid var(--marker-red)", color: "var(--marker-red)" }}
                >
                  {t("slips.wedding")}
                </span>
              )}
            </div>
            <p className="mt-0.5 font-hand text-lg text-ink-soft">{slip.karigarName}</p>
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <span className="font-sketch text-3xl font-bold text-ink">
              {slip.weightGrams.toFixed(1)}g
            </span>
            <DueChip
              day={fmtDate(slip.dueDate, false)}
              month={new Date(slip.dueDate).toLocaleDateString("en-IN", { month: "short" }).toUpperCase()}
            />
          </div>
        </div>

        <SlipStepper slip={slip} className="mt-5" />
      </SketchBox>

      {/* ---- Primary action for current state ---- */}
      {slip.status === "ISSUED" && (
        <SketchBox tone="paper" variant="b" className="space-y-3 px-4 py-4">
          {slip.wastageProposalStatus === "PENDING" ? (
            <WastageProposalBox slip={slip} side="jeweller" onRefresh={onRefresh} />
          ) : (
            <SketchButton
              tone="gold"
              className="min-h-14 w-full text-xl"
              disabled={busy || !online}
              onClick={() =>
                run(async () => {
                  await post(`/api/slips/${slip.id}/confirm`);
                }, t("slip.bothTaps"))
              }
            >
              {t("detail.step1Button")}
            </SketchButton>
          )}
          {!online && (
            <p className="font-hand text-base text-marker-red">{t("offline.signature_disabled")}</p>
          )}
        </SketchBox>
      )}

      {slip.status === "WORKING" && (
        <SketchBox tone="paper" variant="c" className="space-y-3 px-4 py-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="font-sketch text-base font-bold text-ink">
              {t("detail.piece")}
              <input
                value={piece}
                onChange={(e) => setPiece(e.target.value)}
                inputMode="decimal"
                placeholder="24.10"
                className="mt-1 min-h-12 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
              />
            </label>
            <label className="font-sketch text-base font-bold text-ink">
              {t("detail.scrap")}
              <input
                value={scrap}
                onChange={(e) => setScrap(e.target.value)}
                inputMode="decimal"
                placeholder="0.30"
                className="mt-1 min-h-12 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
              />
            </label>
          </div>
          {wastagePreview !== null && (
            <p className="font-hand text-base text-ink">
              {t("detail.wastagePreview", { pct: wastagePreview, agreed: slip.wastageAgreedPct })}
            </p>
          )}
          <SketchButton
            tone="gold"
            data-tour="weigh-return"
            className="min-h-14 w-full text-xl"
            disabled={busy || wastagePreview === null}
            onClick={() =>
              run(async () => {
                await post(`/api/slips/${slip.id}/return`, {
                  pieceWeightGrams: parseFloat(piece),
                  scrapWeightGrams: parseFloat(scrap),
                });
                setPiece("");
                setScrap("");
              }, t("slip.returnRecorded"))
            }
          >
            {t("detail.weighReturn")}
          </SketchButton>
        </SketchBox>
      )}

      {slip.status === "RETURNED" && (
        <div className="space-y-3">
          <WastageMeter
            agreedPct={slip.wastageAgreedPct}
            actualPct={slip.wastageActualPct ?? 0}
          />
          {slip.fairFlag && (
            <SketchBox tone="paper" variant="a" className="px-4 py-3">
              <p className="font-hand text-base text-ink">
                <b className="font-sketch">{t("detail.fairAgent")}</b> {slip.fairFlag}
              </p>
            </SketchBox>
          )}

          <SketchBox tone="paper" variant="c" className="space-y-3 px-4 py-4">
            {slip.disputed && (
              <p className="font-hand text-base font-bold text-marker-red">
                {t("detail.step4Locked")}
              </p>
            )}
            {!slip.jewellerApproved ? (
              <SketchButton
                tone="gold"
                data-tour="approve-slip"
                className="min-h-14 w-full text-xl"
                disabled={slip.disputed || otpBusy || !online}
                onClick={() =>
                  requestOtp({
                    purpose: "approve",
                    targetId: slip.id,
                    title: t("slip.signJeweller", { number: slip.number }),
                    success: t("slip.jewellerApproved"),
                    run: async ({ challengeId, otp }) => {
                      const r = await post(`/api/slips/${slip.id}/approve`, {
                        challengeId,
                        code: otp,
                      });
                      if (r.settled) toast({ title: t("slip.bothApproved") });
                    },
                  })
                }
              >
                {t("detail.approveNow")}
              </SketchButton>
            ) : (
              <SketchButton
                tone="gold"
                className="min-h-14 w-full text-xl"
                disabled={slip.disputed || otpBusy || !online}
                onClick={() =>
                  requestOtp({
                    purpose: "approve",
                    targetId: slip.id,
                    title: t("slip.signKarigar", { number: slip.number }),
                    success: t("slip.karigarApproved", { name: slip.karigarName }),
                    run: async ({ challengeId, otp }) => {
                      const r = await post(`/api/slips/${slip.id}/approve`, {
                        challengeId,
                        code: otp,
                      });
                      if (r.settled) toast({ title: t("slip.bothApproved") });
                    },
                  })
                }
              >
                {t("detail.waitingKarigar", { name: slip.karigarName })}
              </SketchButton>
            )}
            {!online && (
              <p className="font-hand text-base font-bold text-marker-red">
                {t("offline.signature_disabled")}
              </p>
            )}
            <div className="pt-1">
              <p className="sr-only">{t("detail.step4")}</p>
              <div className="flex flex-wrap items-center gap-2">
                <TapChip
                  label={t("common.jeweller")}
                  checked={slip.jewellerApproved}
                  who="jeweller"
                  disabled={slip.disputed || otpBusy || !online}
                  onTap={() =>
                    requestOtp({
                      purpose: "approve",
                      targetId: slip.id,
                      title: t("slip.signJeweller", { number: slip.number }),
                      success: t("slip.jewellerApproved"),
                      run: async ({ challengeId, otp }) => {
                        const r = await post(`/api/slips/${slip.id}/approve`, {
                          challengeId,
                          code: otp,
                        });
                        if (r.settled) toast({ title: t("slip.bothApproved") });
                      },
                    })
                  }
                />
                <TapChip
                  label={slip.karigarName}
                  checked={slip.karigarApproved}
                  who="karigar"
                  disabled={slip.disputed || otpBusy || !online}
                  onTap={() =>
                    requestOtp({
                      purpose: "approve",
                      targetId: slip.id,
                      title: t("slip.signKarigar", { number: slip.number }),
                      success: t("slip.karigarApproved", { name: slip.karigarName }),
                      run: async ({ challengeId, otp }) => {
                        const r = await post(`/api/slips/${slip.id}/approve`, {
                          challengeId,
                          code: otp,
                        });
                        if (r.settled) toast({ title: t("slip.bothApproved") });
                      },
                    })
                  }
                />
              </div>
              <div className="mt-2">
                {statement ? (
                  <div className="border-[2px] border-ink bg-white px-3 py-3 sketch-c">
                    {statement.summary && (
                      <p className="mb-2 font-hand text-base text-ink">{statement.summary}</p>
                    )}
                    <p className="font-sketch font-bold text-ink">{t("detail.statementTitle")}</p>
                    <ul className="mt-1 space-y-0.5 font-hand text-base text-ink">
                      {statement.lines.map((l) => (
                        <li key={l}>• {l}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <SketchButton
                    tone="paper"
                    data-settler="Run Settler"
                    className="min-h-12 text-base"
                    disabled={busy || slip.disputed}
                    onClick={() =>
                      run(async () => {
                        const r = await post("/api/agents/settler", { slipId: slip.id });
                        setStatement({
                          ...r.statement,
                          summary: r.summary,
                          summarySource: r.source,
                        });
                      }, t("slip.settlerBuilt"))
                    }
                  >
                    {t("detail.runSettler")}
                  </SketchButton>
                )}
              </div>
            </div>
            {otpDialog}
          </SketchBox>
        </div>
      )}

      {slip.status === "SETTLED" && (
        <SketchBox tone="green" variant="b" className="px-4 py-4">
          <PaymentPanel slip={slip} side="jeweller" onRefresh={onRefresh} />
        </SketchBox>
      )}

      {/* ---- Closed-by-default accordions ---- */}
      <div className="space-y-2.5">
        <DetailAccordion title={t("detail.accDetails")}>
          <div className="space-y-2 font-hand text-base text-ink">
            <p>
              {t("detail.fine", {
                weight: slip.weightGrams.toFixed(2),
                purity: slip.purity,
                fine: fineGrams(slip.weightGrams, slip.purity).toFixed(2),
              })}{" "}
              <span className="text-ink-soft">{t("detail.fineEquivalent")}</span>
            </p>
            <p>{t("slips.agreedWastage", { pct: slip.wastageAgreedPct })}</p>
            {slip.pieceWeightGrams !== null && (
              <p>
                {t("detail.pieceLabel")} <b>{slip.pieceWeightGrams.toFixed(2)} g</b> ·{" "}
                {t("detail.scrapLabel")} <b>{(slip.scrapWeightGrams ?? 0).toFixed(2)} g</b>
              </p>
            )}
            {slip.makingCharges !== null && (
              <p>
                {t("detail.makingCharges")} <b>{fmtRupees(slip.makingCharges)}</b>
              </p>
            )}
            {slip.photos?.length ? (
              <div className="mt-2 space-y-1 border-t border-dashed border-ink-soft/40 pt-2">
                <p className="font-sketch text-base font-bold text-ink">{t("detail.scalePhoto")}</p>
                {slip.photos.map((photo) => (
                  <p key={photo.id} className="font-hand text-base text-ink">
                    {t("detail.photoLine", {
                      file: photo.filename,
                      weight: photo.weightGrams.toFixed(2),
                      pct: Math.round(photo.confidence * 100),
                    })}
                  </p>
                ))}
              </div>
            ) : null}
            {slip.status === "ISSUED" && slip.wastageProposalStatus !== "PENDING" && (
              <div className="pt-2">
                <WastageProposalBox slip={slip} side="jeweller" onRefresh={onRefresh} />
              </div>
            )}
          </div>
        </DetailAccordion>

        <DetailAccordion title={t("detail.accCustomer")}>
          <CustomerLinkBox key={slip.id} slip={slip} onRefresh={onRefresh} />
        </DetailAccordion>

        {(slip.status === "WORKING" || slip.status === "RETURNED" || slip.disputed) && (
          <DetailAccordion
            title={t("detail.accDispute")}
            badge={
              slip.disputed ? (
                <span
                  className="stamp"
                  style={{ background: "var(--salmon-fill)", border: "2px solid var(--marker-red)", color: "var(--marker-red)" }}
                >
                  {t("slips.dispute")}
                </span>
              ) : undefined
            }
          >
            <DisputeBox slip={slip} side="jeweller" onRefresh={onRefresh} />
          </DetailAccordion>
        )}

        {slip.status === "SETTLED" && (
          <DetailAccordion title={t("detail.accReceipt")}>
            <SignedReceiptBox slip={slip} />
          </DetailAccordion>
        )}

        <DetailAccordion title={t("detail.accProof")}>
          <div className="space-y-3">
            <div className="flex flex-wrap items-center gap-2">
              <TapChip label={t("common.jeweller")} checked={jewellerDone} who="jeweller" disabled />
              <TapChip label={slip.karigarName} checked={karigarDone} who="karigar" disabled />
            </div>
            {slip.status === "RETURNED" && (
              <div>
                {statement ? (
                  <div className="border-[2px] border-ink bg-paper px-3 py-3 sketch-c">
                    {statement.summary && (
                      <p className="mb-2 font-hand text-base text-ink">{statement.summary}</p>
                    )}
                    <p className="font-sketch font-bold text-ink">{t("detail.statementTitle")}</p>
                    <ul className="mt-1 space-y-0.5 font-hand text-base text-ink">
                      {statement.lines.map((l) => (
                        <li key={l}>• {l}</li>
                      ))}
                    </ul>
                  </div>
                ) : (
                  <SketchButton
                    tone="blue"
                    className="min-h-12"
                    disabled={busy || slip.disputed}
                    onClick={() =>
                      run(async () => {
                        const r = await post("/api/agents/settler", { slipId: slip.id });
                        setStatement({
                          ...r.statement,
                          summary: r.summary,
                          summarySource: r.source,
                        });
                      }, t("slip.settlerBuilt"))
                    }
                  >
                    {t("detail.runSettler")}
                  </SketchButton>
                )}
              </div>
            )}
            <p className="font-hand text-base text-ink-soft">{t("detail.footer")}</p>
          </div>
        </DetailAccordion>
      </div>
    </div>
  );
}

/* ================= Issue gold form ================= */

export { IssuePanel, type ScribeDraft } from "./issue-flow";
