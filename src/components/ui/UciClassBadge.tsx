"use client";

import React from "react";
import { getUciClassMeta } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import type { UciClassTier } from "@/lib/types";

interface UciClassBadgeProps {
  uciClass: string | null | undefined;
  showTooltip?: boolean;
  className?: string;
}

const TIER_STYLES: Record<UciClassTier, string> = {
  worldtour:
    "bg-slate-900 text-amber-300 border-amber-500/50 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-400/40",
  "womens-worldtour":
    "bg-rose-700/10 text-rose-700 border-rose-600/30 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-400/35",
  pro: "bg-sky-700/10 text-sky-800 border-sky-600/30 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-400/35",
  class1:
    "bg-slate-600/10 text-slate-700 border-slate-400/40 dark:bg-slate-400/10 dark:text-slate-200 dark:border-slate-500/40",
  class2:
    "bg-stone-500/10 text-stone-700 border-stone-400/35 dark:bg-slate-500/10 dark:text-slate-300 dark:border-slate-600/40",
  championship:
    "bg-amber-500/12 text-amber-900 border-amber-600/40 dark:bg-amber-500/15 dark:text-amber-200 dark:border-amber-400/40",
  "cx-wc":
    "bg-orange-700/12 text-orange-800 border-orange-600/35 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-400/35",
  "cx-c1":
    "bg-amber-700/10 text-amber-800 border-amber-600/30 dark:bg-amber-500/12 dark:text-amber-300 dark:border-amber-500/35",
  "cx-c2":
    "bg-emerald-700/10 text-emerald-800 border-emerald-600/30 dark:bg-emerald-500/12 dark:text-emerald-300 dark:border-emerald-500/35",
  youth:
    "bg-teal-700/10 text-teal-800 border-teal-600/30 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-400/35",
  other:
    "bg-surface-subtle text-ink-secondary border-line",
};

/**
 * Compact monospace UCI category badge with semantic editorial colors (zero purple).
 */
export function UciClassBadge({
  uciClass,
  showTooltip = true,
  className = "",
}: UciClassBadgeProps) {
  const { lang } = useApp();
  const meta = getUciClassMeta(uciClass);

  if (!uciClass || meta.code === "—") {
    return (
      <span className="font-mono text-[11px] text-ink-muted">—</span>
    );
  }

  const tooltip = showTooltip
    ? lang === "en"
      ? meta.labelEn
      : meta.labelDe
    : undefined;

  const isRainbow = meta.tier === "championship";

  return (
    <span
      title={tooltip}
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[11px] font-semibold leading-none tracking-tight whitespace-nowrap ${TIER_STYLES[meta.tier]} ${className}`}
    >
      {isRainbow ? (
        <svg
          width="4"
          height="10"
          viewBox="0 0 4 10"
          aria-hidden="true"
          className="shrink-0 rounded-[1px]"
        >
          <rect x="0" y="0" width="4" height="2" fill="#2563EB" />
          <rect x="0" y="2" width="4" height="2" fill="#DC2626" />
          <rect x="0" y="4" width="4" height="2" fill="#0F172A" />
          <rect x="0" y="6" width="4" height="2" fill="#EAB308" />
          <rect x="0" y="8" width="4" height="2" fill="#16A34A" />
        </svg>
      ) : null}
      <span>{meta.code}</span>
    </span>
  );
}
