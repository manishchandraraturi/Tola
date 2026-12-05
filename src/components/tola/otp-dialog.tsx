"use client";

import { useState, useEffect } from "react";
import { SketchBox, SketchButton, SectionTitle } from "./sketch";
import { useTranslation } from "./language-switcher";

export function OtpDialog({ open, purpose, targetId, title, onClose, onVerified }: { open: boolean; purpose: "issue" | "confirm" | "return" | "approve" | "resolve-dispute"; targetId?: string; title?: string; onClose: () => void; onVerified: (auth: { challengeId: string; otp: string }) => Promise<void> | void }) {
  const { t } = useTranslation();
  const [otp, setOtp] = useState<string>("");
  const [show, setShow] = useState(false);
  // P11-03a: an inline, translated error instead of a browser popup.
  const [error, setError] = useState<string | null>(null);

  const handleInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    let value = e.target.value.replace(/\D/g, ""); // keep only digits
    if (value.length > 6) value = value.slice(0, 6);
    setOtp(value);
    setError(null);
  };

  useEffect(() => {
    // Set show state after first render when open changes
    // We use a ref pattern to avoid setState-in-effect warning
    if (open) {
      const timer = setTimeout(() => setShow(true), 0);
      return () => clearTimeout(timer);
    }
  }, [open]);

  const handleConfirm = async () => {
    if (!otp || otp.length !== 6) {
      setError(t("otp.invalid_code"));
      return;
    }
    const challengeId = localStorage.getItem("tota_otp_challenge_id");
    if (challengeId) {
      await onVerified({ challengeId, otp });
    } else {
      setError(t("otp.no_challenge"));
      return;
    }
    setShow(false);
  };

  if (!show) return null;

  return (
    <SketchBox tone="salmon" variant="c" style={{ padding: "1.5rem", maxWidth: "400px" }}>
      <SectionTitle>{title || t("otp.title")}</SectionTitle>
      <p className="text-ink-soft small mb-4">{t("otp.hint")}</p>

      <div className="mt-4">
        <input
          type="text"
          maxLength={6}
          value={otp}
          onChange={handleInput}
          pattern="[0-9]{6}"
          inputMode="numeric"
          className="w-full border-[2px] border-ink rounded paper-shadow px-3 py-2 text-3xl text-center font-sketch focus-outline"
          aria-label={t("otp.enter")}
          placeholder="123456"
        />
      </div>

      {error && (
        <p role="alert" className="mt-3 font-hand text-sm font-bold text-marker-red">
          {error}
        </p>
      )}

      <div className="mt-6 flex gap-3">
        <SketchButton onClick={handleConfirm} disabled={otp.length !== 6}>
          {t("otp.confirm")}
        </SketchButton>
        <SketchButton onClick={() => setShow(false)} className="ml-3">
          {t("common.cancel")}
        </SketchButton>
      </div>

      <p className="text-ink-soft small mt-4">
        <a href="/api/notifications" className="underline text-ink-soft">
          {t("otp.inbox")}
        </a>
      </p>
    </SketchBox>
  );
}
