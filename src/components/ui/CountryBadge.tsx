"use client";

import React from "react";
import { getCountryInfo, normalizeCountryCode } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";

interface CountryBadgeProps {
  code: string | null | undefined;
  nameFallback?: string | null;
  showName?: boolean;
  showFlag?: boolean;
  compact?: boolean;
  className?: string;
}

/**
 * 100% adblock-safe inline country badge using native Unicode flags + ISO-2 code.
 * Zero external CDN image requests.
 */
export function CountryBadge({
  code,
  nameFallback,
  showName = false,
  showFlag = true,
  compact = false,
  className = "",
}: CountryBadgeProps) {
  const { lang } = useApp();
  const normalized = normalizeCountryCode(code);
  const info = getCountryInfo(normalized);

  if (!normalized && !nameFallback) {
    return <span className="text-ink-muted">—</span>;
  }

  const label = info
    ? lang === "en"
      ? info.nameEn
      : info.nameDe
    : nameFallback || normalized || "";

  const displayCode = info?.code ?? normalized ?? "";

  if (compact) {
    return (
      <span
        title={label}
        className={`inline-flex items-center gap-1 font-mono text-[11px] font-medium text-ink-secondary whitespace-nowrap ${className}`}
      >
        {showFlag && info?.flag ? (
          <span aria-hidden="true" className="text-[12px] leading-none">
            {info.flag}
          </span>
        ) : null}
        <span>{displayCode}</span>
      </span>
    );
  }

  return (
    <span
      title={label}
      className={`inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink whitespace-nowrap ${className}`}
    >
      {showFlag && info?.flag ? (
        <span aria-hidden="true" className="text-[12px] leading-none">
          {info.flag}
        </span>
      ) : null}
      <span className="font-mono font-semibold tracking-tight">{displayCode}</span>
      {showName && label && label !== displayCode ? (
        <span className="font-sans font-normal text-ink-secondary">{label}</span>
      ) : null}
    </span>
  );
}
