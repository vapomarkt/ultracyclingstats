"use client";

import React from "react";
import { useApp } from "@/components/providers/AppContext";
import type { AgeCategory, Discipline, Gender, RaceStatus } from "@/lib/types";

export function DisciplineBadge({
  discipline,
  compact = false,
}: {
  discipline: Discipline | string | null | undefined;
  compact?: boolean;
}) {
  const { t } = useApp();
  const isCx = discipline === "cyclocross";
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide whitespace-nowrap ${
        isCx
          ? "border-orange-600/30 bg-orange-600/10 text-orange-800 dark:border-orange-400/30 dark:bg-orange-500/15 dark:text-orange-300"
          : "border-line bg-surface-subtle text-ink-secondary"
      }`}
    >
      {compact
        ? isCx
          ? "CX"
          : t("common.road").slice(0, 3).toUpperCase()
        : isCx
          ? t("common.cyclocross")
          : t("common.road")}
    </span>
  );
}

export function GenderAgeBadge({
  gender,
  ageCategory,
  compact = false,
}: {
  gender: Gender | string | null | undefined;
  ageCategory?: AgeCategory | string | null;
  compact?: boolean;
}) {
  const { t } = useApp();
  const gLabel =
    gender === "women"
      ? compact
        ? "W"
        : t("common.women")
      : gender === "mixed"
        ? compact
          ? "Mix"
          : t("common.mixed")
        : compact
          ? "M"
          : t("common.men");

  const ageLabel =
    ageCategory && ageCategory !== "elite"
      ? ageCategory === "u23"
        ? "U23"
        : t("common.junior")
      : null;

  const isWomen = gender === "women";

  return (
    <span
      className={`inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold whitespace-nowrap ${
        isWomen
          ? "border-rose-600/25 bg-rose-600/10 text-rose-700 dark:border-rose-400/30 dark:bg-rose-500/15 dark:text-rose-300"
          : "border-line bg-surface-subtle text-ink-secondary"
      }`}
    >
      <span>{gLabel}</span>
      {ageLabel ? (
        <span className="font-mono text-[9.5px] opacity-80">{ageLabel}</span>
      ) : null}
    </span>
  );
}

export function RaceStatusBadge({
  status,
  isToday = false,
}: {
  status: RaceStatus | string | null | undefined;
  isToday?: boolean;
}) {
  const { t } = useApp();

  if (status === "live") {
    return (
      <span className="inline-flex items-center gap-1.5 rounded border border-red-600/40 bg-red-600/12 px-1.5 py-0.5 text-[10px] font-bold uppercase tracking-wider text-red-700 dark:border-red-500/40 dark:bg-red-500/20 dark:text-red-300 whitespace-nowrap">
        <span
          aria-hidden="true"
          className="ucs-live-dot inline-block h-1.5 w-1.5 rounded-full bg-red-600 dark:bg-red-400"
        />
        {t("common.live")}
      </span>
    );
  }

  if (isToday && status !== "finished" && status !== "cancelled") {
    return (
      <span className="inline-flex items-center rounded border border-emerald-600/35 bg-emerald-600/12 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-emerald-700 dark:border-emerald-500/35 dark:bg-emerald-500/15 dark:text-emerald-300 whitespace-nowrap">
        {t("common.today")}
      </span>
    );
  }

  if (status === "finished") {
    return (
      <span className="inline-flex items-center rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-secondary whitespace-nowrap">
        {t("common.finished")}
      </span>
    );
  }

  if (status === "cancelled") {
    return (
      <span className="inline-flex items-center rounded border border-red-500/30 bg-red-500/10 px-1.5 py-0.5 text-[10px] font-medium text-red-700 dark:text-red-300 whitespace-nowrap">
        {t("common.cancelled")}
      </span>
    );
  }

  return (
    <span className="inline-flex items-center rounded border border-amber-600/25 bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-medium text-amber-800 dark:border-amber-400/30 dark:bg-amber-500/15 dark:text-amber-300 whitespace-nowrap">
      {t("common.upcoming")}
    </span>
  );
}
