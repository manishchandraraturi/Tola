"use client";

import * as React from "react";
import { cn } from "@/lib/utils";

export function HomeTile({
  doodle,
  label,
  value,
  tone,
  onClick,
}: {
  doodle: string;
  label: string;
  value: string | number;
  tone: "gold" | "orange" | "red";
  onClick?: () => void;
}) {
  const bg =
    tone === "gold"
      ? "var(--gold)"
      : tone === "orange"
        ? "var(--orange-fill)"
        : "var(--salmon-fill)";
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex min-h-28 flex-col items-center justify-center gap-1 border-[2.5px] border-ink p-4 text-center sketch-c transition-transform hover:-translate-y-0.5"
      )}
      style={{ background: bg }}
    >
      <img src={`/doodles/${doodle}.png`} alt="" className="h-10 w-10 object-contain" />
      <p className="font-sketch text-4xl font-bold leading-none text-ink">{value}</p>
      <p className="font-hand text-sm font-bold text-ink">{label}</p>
    </button>
  );
}
