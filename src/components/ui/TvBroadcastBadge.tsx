"use client";

import React from "react";
import { ExternalLink, Tv } from "lucide-react";
import { formatTime } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import type { TvAccessType, TvBroadcastDto } from "@/lib/types";

interface TvBroadcastBadgeProps {
  broadcast: TvBroadcastDto;
  showCountry?: boolean;
  showTime?: boolean;
  compact?: boolean;
  className?: string;
}

const ACCESS_STYLES: Record<TvAccessType, string> = {
  free: "border-emerald-600/35 bg-emerald-600/12 text-emerald-800 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-300",
  freemium:
    "border-teal-600/35 bg-teal-600/12 text-teal-800 dark:border-teal-500/35 dark:bg-teal-500/15 dark:text-teal-300",
  stream:
    "border-sky-600/30 bg-sky-600/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-300",
  pay: "border-line bg-surface-subtle text-ink-secondary",
};

export function AccessTypePill({ accessType }: { accessType: TvAccessType }) {
  const { t } = useApp();
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${ACCESS_STYLES[accessType] ?? ACCESS_STYLES.pay}`}
    >
      {t(`tv.accessTypes.${accessType}`)}
    </span>
  );
}

/**
 * Compact broadcast pill with country code, broadcaster name, Free/Pay color coding,
 * local timezone broadcast window, and clickable stream/guide link.
 */
export function TvBroadcastBadge({
  broadcast,
  showCountry = true,
  showTime = true,
  compact = false,
  className = "",
}: TvBroadcastBadgeProps) {
  const { lang, timezone, t } = useApp();
  const href = broadcast.streamUrl || broadcast.guideUrl || null;
  const startLabel = broadcast.startTimeUtc
    ? formatTime(broadcast.startTimeUtc, timezone, lang)
    : null;
  const endLabel = broadcast.endTimeUtc
    ? formatTime(broadcast.endTimeUtc, timezone, lang)
    : null;
  const timeWindow =
    startLabel && endLabel
      ? `${startLabel}–${endLabel}`
      : startLabel || null;

  const isFree = broadcast.accessType === "free";

  const inner = (
    <>
      <Tv
        className={`h-3 w-3 shrink-0 ${
          isFree
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-ink-muted"
        }`}
        aria-hidden="true"
      />
      {showCountry ? (
        <span className="font-mono text-[10px] font-bold uppercase opacity-80">
          {broadcast.countryCode}
        </span>
      ) : null}
      <span className="font-medium truncate max-w-[130px]">
        {broadcast.broadcaster}
      </span>
      {!compact ? (
        <span
          className={`rounded px-1 py-px text-[9.5px] font-semibold uppercase ${
            isFree
              ? "bg-emerald-600/15 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300"
              : "bg-surface text-ink-muted border border-line"
          }`}
        >
          {t(`tv.accessTypes.${broadcast.accessType}`)}
        </span>
      ) : null}
      {showTime && timeWindow ? (
        <span className="font-mono text-[10.5px] opacity-85 tnum">
          {timeWindow}
        </span>
      ) : null}
      {href ? (
        <ExternalLink className="h-2.5 w-2.5 shrink-0 opacity-65" aria-hidden="true" />
      ) : null}
    </>
  );

  const baseClass = `inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[11px] leading-tight whitespace-nowrap transition-colors ${
    isFree
      ? "border-emerald-600/35 bg-emerald-600/10 text-emerald-900 hover:bg-emerald-600/15 dark:border-emerald-500/35 dark:bg-emerald-500/12 dark:text-emerald-200 dark:hover:bg-emerald-500/20"
      : "border-line bg-surface-subtle text-ink hover:border-line-strong hover:bg-surface-hover"
  } ${className}`;

  if (href) {
    return (
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        title={`${broadcast.broadcaster} (${broadcast.countryCode}) · ${t(`tv.accessTypes.${broadcast.accessType}`)}${timeWindow ? ` · ${timeWindow}` : ""}`}
        className={baseClass}
      >
        {inner}
      </a>
    );
  }

  return (
    <span
      title={`${broadcast.broadcaster} (${broadcast.countryCode}) · ${t(`tv.accessTypes.${broadcast.accessType}`)}${timeWindow ? ` · ${timeWindow}` : ""}`}
      className={baseClass}
    >
      {inner}
    </span>
  );
}
