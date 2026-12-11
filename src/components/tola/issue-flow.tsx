"use client";

import * as React from "react";
import { Camera, Check, ChevronDown, HelpCircle, Keyboard, Mic } from "lucide-react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { DueChip, SketchBox, SketchButton } from "./sketch";
import { VoiceScribeCard, type VoiceDraft } from "./voice-scribe";
import { ScalePhotoCard, type ScalePhotoDraft } from "./scale-photo";
import { useTranslation } from "./language-switcher";
import { useToast } from "@/hooks/use-toast";
import { submitOrQueue } from "@/lib/offline";
import { fmtDate, fmtRupees, type KarigarRow, type SlipRow } from "./types";

export type ScribeDraft = {
  karigarId?: string;
  weightGrams?: number;
  purity?: string;
  job?: string;
  isWedding?: boolean;
  dueDate?: string;
  wastageAgreedPct?: number;
  source?: "voice" | "typed" | "photo";
  photo?: {
    sha256: string;
    filename: string;
    weightGrams: number;
    confidence: number;
  };
};

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

export function IssuePanel({
  karigars,
  onCreated,
  onRefresh,
  prefill,
}: {
  karigars: KarigarRow[];
  onCreated: (slip: SlipRow) => void;
  onRefresh?: () => void;
  prefill?: ScribeDraft | null;
}) {
  const { toast } = useToast();
  const { t } = useTranslation();

  const [step, setStep] = React.useState<1 | 2 | 3>(1);
  const [karigarId, setKarigarId] = React.useState(() =>
    karigars.length === 1 ? karigars[0].id : (karigars[0]?.id ?? "")
  );
  const [weight, setWeight] = React.useState("");
  const [purity, setPurity] = React.useState("22K");
  const [inputMode, setInputMode] = React.useState<"type" | "speak" | "snap">("type");
  const [confirmWeight, setConfirmWeight] = React.useState<number | null>(null);
  const [job, setJob] = React.useState("");
  const [wedding, setWedding] = React.useState(false);
  const [wastage, setWastage] = React.useState("3");
  const [labourRate, setLabourRate] = React.useState("380");
  const [due, setDue] = React.useState(() => addDaysIso(7));
  const [showDatePicker, setShowDatePicker] = React.useState(false);
  const [customerName, setCustomerName] = React.useState("");
  const [customerPhone, setCustomerPhone] = React.useState("");
  const [termsOpen, setTermsOpen] = React.useState(false);
  const [customerOpen, setCustomerOpen] = React.useState(false);
  const [source, setSource] = React.useState<"voice" | "typed" | "photo">("typed");
  const [photoMeta, setPhotoMeta] = React.useState<ScribeDraft["photo"] | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [helpOpen, setHelpOpen] = React.useState(false);
  const [errors, setErrors] = React.useState<{ karigar?: string; weight?: string; job?: string }>({});
  const [sentSlip, setSentSlip] = React.useState<SlipRow | null>(null);

  /* eslint-disable react-hooks/set-state-in-effect -- one-shot draft prefill */
  React.useEffect(() => {
    if (!prefill) return;
    if (prefill.karigarId) setKarigarId(prefill.karigarId);
    if (prefill.source) setSource(prefill.source);
    if (prefill.weightGrams) {
      setWeight(String(prefill.weightGrams));
      setConfirmWeight(prefill.weightGrams);
    }
    if (prefill.purity) setPurity(prefill.purity);
    if (prefill.job) setJob(prefill.job);
    if (prefill.isWedding !== undefined) setWedding(prefill.isWedding);
    if (prefill.wastageAgreedPct !== undefined) setWastage(String(prefill.wastageAgreedPct));
    if (prefill.dueDate) setDue(prefill.dueDate.slice(0, 10));
    if (prefill.photo) setPhotoMeta(prefill.photo);
  }, [prefill]);
  /* eslint-enable react-hooks/set-state-in-effect */

  const selectedKarigar = karigars.find((k) => k.id === karigarId) ?? karigars[0] ?? null;
  const weightNum = parseFloat(weight);
  const labourRateNum = parseFloat(labourRate);
  const makingCharges = (() => {
    if (!isFinite(weightNum) || weightNum <= 0 || !isFinite(labourRateNum) || labourRateNum <= 0) {
      return null;
    }
    return Math.round((weightNum * labourRateNum) / 10) * 10;
  })();

  function applyVoice(draft: VoiceDraft) {
    if (draft.karigarId) setKarigarId(draft.karigarId);
    if (draft.weightGrams) {
      setWeight(String(draft.weightGrams));
      setConfirmWeight(draft.weightGrams);
    }
    if (draft.purity) setPurity(draft.purity);
    if (draft.job) setJob(draft.job);
    if (draft.isWedding !== undefined) setWedding(draft.isWedding);
    if (draft.wastageAgreedPct !== undefined) setWastage(String(draft.wastageAgreedPct));
    if (draft.dueDate) setDue(draft.dueDate.slice(0, 10));
    setSource(draft.source ?? "voice");
    setErrors((prev) => ({ ...prev, weight: undefined }));
    toast({
      title: t("issue.voiceAccepted"),
      description: t("issue.voiceAcceptedHint"),
    });
  }

  function applyPhoto(draft: ScalePhotoDraft) {
    setWeight(String(draft.weightGrams));
    setConfirmWeight(draft.weightGrams);
    setPhotoMeta({
      sha256: draft.sha256,
      filename: draft.filename,
      weightGrams: draft.weightGrams,
      confidence: draft.confidence,
    });
    setSource("photo");
    setErrors((prev) => ({ ...prev, weight: undefined }));
    toast({
      title: t("issue.photoAccepted"),
      description: t("issue.photoAcceptedHint"),
    });
  }

  function resetForm() {
    setSentSlip(null);
    setStep(1);
    setWeight("");
    setConfirmWeight(null);
    setJob("");
    setWedding(false);
    setCustomerName("");
    setCustomerPhone("");
    setSource("typed");
    setPhotoMeta(null);
    setInputMode("type");
    setErrors({});
  }

  function goNext() {
    if (step === 1) {
      if (!karigarId) {
        setErrors({ karigar: t("issue.errKarigar") });
        return;
      }
      setErrors({});
      setStep(2);
      return;
    }
    if (step === 2) {
      if (!isFinite(weightNum) || weightNum <= 0) {
        setErrors({ weight: t("issue.errWeight") });
        return;
      }
      setErrors({});
      setStep(3);
    }
  }

  async function submit() {
    if (job.trim().length <= 2) {
      setErrors({ job: t("issue.errJob") });
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const payload = {
        karigarId,
        weightGrams: weightNum,
        purity,
        job,
        isWedding: wedding,
        wastageAgreedPct: parseFloat(wastage),
        labourRatePerGram: parseFloat(labourRate),
        dueDate: new Date(due + "T09:00:00").toISOString(),
        customerName,
        customerPhone,
        source,
        photo: photoMeta
          ? {
              ...photoMeta,
              weightGrams: weightNum || photoMeta.weightGrams,
            }
          : undefined,
      };

      const result = await submitOrQueue({
        url: "/api/slips",
        body: payload,
        label: t("issue.queueLabel", { job }),
      });

      if (result.queued) {
        toast({
          title: t("issue.offlineTitle"),
          description: t("issue.offlineHint"),
        });
        resetForm();
        return;
      }

      if (result.status >= 400) {
        const message =
          (result.body as { error?: string } | null)?.error ?? t("issue.fieldError");
        throw new Error(message);
      }

      const r = result.body as { slip: SlipRow };
      toast({
        title: t("issue.issued", { number: r.slip.number }),
        description: t("issue.issuedHint"),
      });
      setSentSlip(r.slip);
      onRefresh?.();
    } catch (e) {
      toast({
        title: t("issue.failed"),
        description: e instanceof Error && e.message ? e.message : t("issue.fieldError"),
        variant: "destructive",
      });
    } finally {
      setBusy(false);
    }
  }

  const helpSteps = [
    { doodle: "bar_s", label: t("home.stepGive") },
    { doodle: "phone", label: t("home.stepConfirm") },
    { doodle: "scale_s", label: t("home.stepCheck") },
    { doodle: "coins", label: t("home.stepPay") },
  ];

  if (sentSlip) {
    return (
      <SketchBox tone="green" variant="b" className="mx-auto max-w-xl px-6 py-8 text-center">
        <img src="/doodles/bar_s.png" alt="" className="mx-auto h-20 w-20 object-contain" />
        <p className="mt-4 font-sketch text-2xl font-bold text-ink">
          {t("issue.sentSuccess", { name: sentSlip.karigarName })}
        </p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <SketchButton
            tone="gold"
            className="min-h-14 text-lg"
            onClick={() => onCreated(sentSlip)}
          >
            {t("issue.seeJob")}
          </SketchButton>
          <SketchButton
            tone="paper"
            className="min-h-14 text-lg"
            onClick={resetForm}
          >
            {t("issue.giveMore")}
          </SketchButton>
        </div>
      </SketchBox>
    );
  }

  const tomorrowIso = addDaysIso(1);
  const threeDaysIso = addDaysIso(3);
  const oneWeekIso = addDaysIso(7);
  const dueObj = new Date(due + "T09:00:00");

  return (
    <div className="mx-auto max-w-xl space-y-4">
      <SketchBox tone="paper" variant="b" className="px-4 py-5 sm:px-6">
        {/* Top bar: 1-2-3 progress dots + ? help */}
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            {([1, 2, 3] as const).map((n) => (
              <button
                key={n}
                type="button"
                disabled={n > step}
                onClick={() => {
                  if (n < step) setStep(n);
                }}
                aria-current={step === n ? "step" : undefined}
                className={`flex h-10 w-10 items-center justify-center rounded-full border-[2.5px] font-sketch text-base font-bold transition-all ${
                  step === n
                    ? "border-ink bg-[var(--gold)] text-ink"
                    : n < step
                      ? "border-[var(--green-line)] bg-[var(--green-fill)] text-[var(--green-ink)]"
                      : "border-ink-soft/40 bg-white text-ink-soft"
                }`}
              >
                {n < step ? <Check className="h-4 w-4" /> : n}
              </button>
            ))}
            <span className="ml-2 font-sketch text-xl font-bold text-ink">
              {step === 1
                ? t("issue.stepWho")
                : step === 2
                  ? t("issue.stepHowMuch")
                  : t("issue.stepCheck")}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setHelpOpen(true)}
            aria-label={t("home.howTola")}
            className="flex h-12 w-12 shrink-0 items-center justify-center border-[2.5px] border-ink bg-white text-ink sketch-c"
          >
            <HelpCircle className="h-6 w-6" aria-hidden="true" />
          </button>
        </div>

        {/* ---- STEP 1: WHO? ---- */}
        {step === 1 && (
          <div className="mt-5 space-y-3">
            {karigars.map((k) => {
              const selected = k.id === karigarId;
              return (
                <button
                  key={k.id}
                  type="button"
                  onClick={() => {
                    setKarigarId(k.id);
                    setErrors({});
                  }}
                  className={`flex min-h-16 w-full items-center gap-3 border-[2.5px] px-4 py-3 text-left transition-all sketch-c ${
                    selected
                      ? "border-ink bg-[var(--marker-yellow)] ring-2 ring-[var(--gold-deep)]"
                      : "border-ink-soft/60 bg-white hover:border-ink"
                  }`}
                >
                  <img
                    src="/doodles/karigar.png"
                    alt={k.name}
                    className="h-12 w-12 shrink-0 object-contain"
                  />
                  <div className="min-w-0 flex-1">
                    <p className="font-sketch text-lg font-bold text-ink">{k.name}</p>
                    <p className="font-hand text-base text-ink-soft">{k.speciality}</p>
                  </div>
                  <span className="shrink-0 font-sketch text-base font-bold text-ink">
                    {t("issue.goldWithHim", { weight: k.goldBalance.toFixed(1) })}
                  </span>
                </button>
              );
            })}
            {errors.karigar && (
              <p className="font-hand text-base font-bold text-marker-red">{errors.karigar}</p>
            )}
          </div>
        )}

        {/* ---- STEP 2: HOW MUCH? ---- */}
        {step === 2 && (
          <div className="mt-5 space-y-5">
            <div className="flex items-center gap-3 border-[2.5px] border-ink bg-white px-4 py-3 sketch-c">
              <img
                src="/doodles/scale_s.png"
                alt=""
                className="h-12 w-12 shrink-0 object-contain"
              />
              <input
                value={weight}
                onChange={(e) => {
                  setWeight(e.target.value);
                  setConfirmWeight(null);
                  setErrors({});
                }}
                inputMode="decimal"
                placeholder="25.4"
                aria-label={t("issue.weight")}
                className="min-w-0 flex-1 bg-transparent font-sketch text-[32px] font-bold leading-none text-ink outline-none"
              />
              <span className="font-sketch text-lg font-bold text-ink-soft">
                {t("issue.grams")}
              </span>
            </div>
            {errors.weight && (
              <p className="-mt-3 font-hand text-base font-bold text-marker-red">{errors.weight}</p>
            )}

            {confirmWeight !== null && (
              <div className="flex items-center justify-between gap-2 border-[2px] border-[var(--green-line)] bg-[var(--green-fill)] px-3 py-2 sketch-c">
                <span className="font-sketch text-base font-bold text-[var(--green-ink)]">
                  {t("issue.checkWeight", { weight: confirmWeight })}
                </span>
                <SketchButton
                  tone="green"
                  className="min-h-10 !px-3 !py-1 text-base"
                  onClick={() => setConfirmWeight(null)}
                >
                  {t("issue.checkOk")}
                </SketchButton>
              </div>
            )}

            {/* Three equal input mode buttons */}
            <div className="grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={() => setInputMode("type")}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 border-[2.5px] px-2 py-2 font-sketch text-sm font-bold sketch-c ${
                  inputMode === "type"
                    ? "border-ink bg-[var(--marker-yellow)] text-ink"
                    : "border-ink-soft/60 bg-white text-ink-soft"
                }`}
              >
                <Keyboard className="h-5 w-5" />
                {t("issue.modeType")}
              </button>
              <button
                type="button"
                onClick={() => setInputMode("speak")}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 border-[2.5px] px-2 py-2 font-sketch text-sm font-bold sketch-c ${
                  inputMode === "speak"
                    ? "border-ink bg-[var(--marker-yellow)] text-ink"
                    : "border-ink-soft/60 bg-white text-ink-soft"
                }`}
              >
                <Mic className="h-5 w-5" />
                {t("issue.modeSpeak")}
              </button>
              <button
                type="button"
                onClick={() => setInputMode("snap")}
                className={`flex min-h-12 flex-col items-center justify-center gap-1 border-[2.5px] px-2 py-2 font-sketch text-sm font-bold sketch-c ${
                  inputMode === "snap"
                    ? "border-ink bg-[var(--marker-yellow)] text-ink"
                    : "border-ink-soft/60 bg-white text-ink-soft"
                }`}
              >
                <Camera className="h-5 w-5" />
                {t("issue.modeSnap")}
              </button>
            </div>

            {inputMode === "snap" && <ScalePhotoCard onUse={applyPhoto} />}
            {inputMode === "speak" && <VoiceScribeCard onUse={applyVoice} showVoiceControls />}

            {/* Purity big pill buttons */}
            <div>
              <p className="mb-2 font-sketch text-base font-bold text-ink">{t("issue.purity")}</p>
              <div className="grid grid-cols-3 gap-2">
                {["18K", "22K", "24K"].map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setPurity(p)}
                    className={`min-h-12 rounded-full border-[2.5px] font-sketch text-lg font-bold transition-all ${
                      purity === p
                        ? "border-ink bg-[var(--gold)] text-ink"
                        : "border-ink-soft/60 bg-white text-ink-soft"
                    }`}
                  >
                    {p}
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ---- STEP 3: CHECK AND SEND ---- */}
        {step === 3 && (
          <div className="mt-5 space-y-4">
            {/* Slip summary card */}
            <SketchBox tone="white" variant="c" className="px-4 py-3">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="font-sketch text-lg font-bold text-ink">
                    {job.trim() || t("issue.jobPlaceholder")}
                  </p>
                  <p className="font-hand text-base text-ink-soft">
                    {selectedKarigar?.name ?? "—"}
                  </p>
                  {wedding && (
                    <span
                      className="stamp mt-1"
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
                <div className="flex items-center gap-2">
                  <span className="font-sketch text-2xl font-bold text-ink">
                    {isFinite(weightNum) ? weightNum.toFixed(1) : "0"}g {purity}
                  </span>
                  <DueChip
                    day={fmtDate(dueObj, false)}
                    month={dueObj.toLocaleDateString("en-IN", { month: "short" }).toUpperCase()}
                  />
                </div>
              </div>
            </SketchBox>

            {/* Job name */}
            <label className="block font-sketch text-base font-bold text-ink">
              {t("issue.job")}
              <input
                value={job}
                onChange={(e) => {
                  setJob(e.target.value);
                  setErrors({});
                }}
                placeholder={t("issue.jobPlaceholder")}
                className="mt-1 min-h-12 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c outline-none focus:ring-2 focus:ring-[var(--gold)]"
              />
            </label>
            {errors.job && (
              <p className="-mt-2 font-hand text-base font-bold text-marker-red">{errors.job}</p>
            )}

            {/* Due date quick buttons */}
            <div>
              <p className="mb-2 font-sketch text-base font-bold text-ink">{t("common.dueDate")}</p>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {[
                  { label: t("issue.dueTomorrow"), iso: tomorrowIso },
                  { label: t("issue.due3Days"), iso: threeDaysIso },
                  { label: t("issue.due1Week"), iso: oneWeekIso },
                ].map((opt) => (
                  <button
                    key={opt.label}
                    type="button"
                    onClick={() => {
                      setDue(opt.iso);
                      setShowDatePicker(false);
                    }}
                    className={`min-h-12 border-[2px] px-2 py-2 font-sketch text-sm font-bold sketch-c ${
                      !showDatePicker && due === opt.iso
                        ? "border-ink bg-[var(--marker-yellow)] text-ink"
                        : "border-ink-soft/60 bg-white text-ink-soft"
                    }`}
                  >
                    {opt.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => setShowDatePicker((v) => !v)}
                  className={`min-h-12 border-[2px] px-2 py-2 font-sketch text-sm font-bold sketch-c ${
                    showDatePicker
                      ? "border-ink bg-[var(--marker-yellow)] text-ink"
                      : "border-ink-soft/60 bg-white text-ink-soft"
                  }`}
                >
                  {t("issue.duePick")}
                </button>
              </div>
              {showDatePicker && (
                <input
                  type="date"
                  value={due}
                  onChange={(e) => setDue(e.target.value)}
                  className="mt-2 min-h-12 w-full border-[2.5px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c"
                />
              )}
            </div>

            {/* Wedding order switch */}
            <button
              type="button"
              role="switch"
              aria-checked={wedding}
              onClick={() => setWedding((w) => !w)}
              className={`flex min-h-12 w-full items-center justify-between border-[2.5px] px-4 py-2 font-sketch text-base font-bold sketch-c ${
                wedding
                  ? "border-[var(--marker-red)] bg-[var(--salmon-fill)] text-[var(--marker-red)]"
                  : "border-ink-soft/60 bg-white text-ink"
              }`}
            >
              <span>{t("issue.wedding")}</span>
              <span
                className={`inline-flex h-7 w-12 items-center rounded-full border-2 border-ink p-0.5 transition-colors ${
                  wedding ? "bg-[var(--marker-red)] justify-end" : "bg-[var(--gray-fill)] justify-start"
                }`}
              >
                <span className="h-5 w-5 rounded-full bg-white" />
              </span>
            </button>

            {/* Collapsed Terms */}
            <div className="border-[2px] border-ink-soft/60 bg-white sketch-c">
              <button
                type="button"
                onClick={() => setTermsOpen((v) => !v)}
                aria-expanded={termsOpen}
                className="flex min-h-12 w-full items-center justify-between px-4 py-2 font-sketch text-base font-bold text-ink"
              >
                <span>{t("issue.terms")}</span>
                <ChevronDown
                  className={`h-5 w-5 transition-transform ${termsOpen ? "rotate-180" : ""}`}
                />
              </button>
              {termsOpen && (
                <div className="space-y-3 border-t-2 border-dashed border-ink-soft/40 px-4 py-3">
                  <p className="font-hand text-base text-ink-soft">{t("issue.termsNote")}</p>
                  <div className="grid gap-3 sm:grid-cols-2">
                    <label className="font-sketch text-base font-bold text-ink">
                      {t("issue.wastage")}
                      <input
                        value={wastage}
                        onChange={(e) => setWastage(e.target.value)}
                        inputMode="decimal"
                        className="mt-1 min-h-12 w-full border-[2px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c"
                      />
                    </label>
                    <label className="font-sketch text-base font-bold text-ink">
                      {t("issue.labourRate")}
                      <input
                        value={labourRate}
                        onChange={(e) => setLabourRate(e.target.value)}
                        inputMode="decimal"
                        className="mt-1 min-h-12 w-full border-[2px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c"
                      />
                    </label>
                  </div>
                  {makingCharges !== null && (
                    <p className="font-hand text-base text-ink-soft">
                      {t("issue.making", { amount: fmtRupees(makingCharges), rate: labourRate })}
                    </p>
                  )}
                </div>
              )}
            </div>

            {/* Collapsed Customer (optional) */}
            <div className="border-[2px] border-ink-soft/60 bg-white sketch-c">
              <button
                type="button"
                onClick={() => setCustomerOpen((v) => !v)}
                aria-expanded={customerOpen}
                className="flex min-h-12 w-full items-center justify-between px-4 py-2 font-sketch text-base font-bold text-ink"
              >
                <span>{t("issue.customerOptional")}</span>
                <ChevronDown
                  className={`h-5 w-5 transition-transform ${customerOpen ? "rotate-180" : ""}`}
                />
              </button>
              {customerOpen && (
                <div className="grid gap-3 border-t-2 border-dashed border-ink-soft/40 px-4 py-3 sm:grid-cols-2">
                  <label className="font-sketch text-base font-bold text-ink">
                    {t("customer.name")}
                    <input
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      placeholder="Ananya Rao"
                      className="mt-1 min-h-12 w-full border-[2px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c"
                    />
                  </label>
                  <label className="font-sketch text-base font-bold text-ink">
                    {t("customer.phone")}
                    <input
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      inputMode="tel"
                      placeholder="+91 90080 22114"
                      className="mt-1 min-h-12 w-full border-[2px] border-ink bg-white px-3 py-2 font-hand text-lg text-ink sketch-c"
                    />
                  </label>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Navigation buttons */}
        <div className="mt-6 flex items-center gap-3">
          {step > 1 && (
            <SketchButton
              tone="paper"
              className="min-h-12 px-5 text-base"
              onClick={() => {
                setErrors({});
                setStep((s) => (s === 3 ? 2 : 1));
              }}
            >
              {t("issue.back")}
            </SketchButton>
          )}
          {step < 3 ? (
            <SketchButton
              tone="gold"
              className="ml-auto min-h-14 flex-1 text-xl"
              onClick={goNext}
            >
              {t("issue.nextStep")}
            </SketchButton>
          ) : (
            <SketchButton
              tone="gold"
              disabled={busy}
              onClick={submit}
              className="ml-auto min-h-14 flex-1 text-xl"
            >
              {t("issue.sendToKarigar")}
            </SketchButton>
          )}
        </div>
      </SketchBox>

      {/* Help modal with 4-step picture strip */}
      <Dialog open={helpOpen} onOpenChange={setHelpOpen}>
        <DialogContent className="border-[2.5px] border-ink bg-paper font-hand sm:max-w-lg">
          <DialogHeader>
            <DialogTitle className="font-sketch text-2xl font-bold text-ink">
              {t("home.howTola")}
            </DialogTitle>
          </DialogHeader>
          <div className="grid grid-cols-4 gap-2 py-2 text-center">
            {helpSteps.map((s, i) => (
              <div key={i} className="flex flex-col items-center gap-1">
                <img
                  src={`/doodles/${s.doodle}.png`}
                  alt={s.label}
                  className="h-12 w-12 object-contain"
                />
                <p className="font-hand text-xs font-bold text-ink">{s.label}</p>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
