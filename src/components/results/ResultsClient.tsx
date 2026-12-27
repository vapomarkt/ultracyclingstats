"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  Trophy,
} from "lucide-react";
import { formatDate, formatGapSeconds } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge, GenderAgeBadge } from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import type { PodiumEntry, ResultsResponseDto } from "@/lib/types";

export interface ResultsInitialFilters {
  season: string;
  month: string;
  discipline: string;
  gender: string;
  ageCategory: string;
  uciClass: string;
  search: string;
}

interface ResultsClientProps {
  initialData: ResultsResponseDto;
  initialFilters: ResultsInitialFilters;
}

const SEASONS = ["all", "2025", "2026", "2027"] as const;
const UCI_CLASSES = [
  "all",
  "1.UWT",
  "2.UWT",
  "1.WWT",
  "2.WWT",
  "1.Pro",
  "2.Pro",
  "1.1",
  "2.1",
  "1.2",
  "2.2",
  "WC",
  "CC",
  "CN",
  "CDM",
  "C1",
  "C2",
] as const;

function PodiumCell({
  entry,
  medalClass,
}: {
  entry?: PodiumEntry;
  medalClass: string;
}) {
  if (!entry) return <span className="text-ink-muted">—</span>;

  return (
    <div className="flex flex-col leading-tight">
      <div className="flex items-center gap-1.5">
        <span
          className={`inline-block h-2 w-2 shrink-0 rounded-full ${medalClass}`}
          aria-hidden="true"
        />
        {entry.riderSlug ? (
          <Link
            href={`/riders/${entry.riderSlug}`}
            prefetch={false}
            className="font-semibold text-ink hover:text-accent hover:underline"
          >
            {entry.riderName}
          </Link>
        ) : (
          <span className="font-semibold text-ink">{entry.riderName}</span>
        )}
        {entry.riderNationality ? (
          <CountryBadge
            code={entry.riderNationality}
            showFlag={false}
            compact
          />
        ) : null}
      </div>
      <div className="mt-0.5 flex items-center gap-2 pl-3.5 text-[11px] text-ink-muted">
        {entry.teamName ? (
          <span className="truncate max-w-[145px]">{entry.teamName}</span>
        ) : null}
        {entry.timeText ? (
          <span className="font-mono tnum">{entry.timeText}</span>
        ) : entry.gapSeconds !== null &&
          entry.gapSeconds !== undefined &&
          entry.rank > 1 ? (
          <span className="font-mono tnum">
            {formatGapSeconds(entry.gapSeconds)}
          </span>
        ) : null}
      </div>
    </div>
  );
}

export function ResultsClient({
  initialData,
  initialFilters,
}: ResultsClientProps) {
  const { lang, t } = useApp();

  const [data, setData] = useState<ResultsResponseDto>(initialData);
  const [filters, setFilters] = useState<ResultsInitialFilters>(initialFilters);
  const [searchDraft, setSearchDraft] = useState(initialFilters.search);
  const [offset, setOffset] = useState(initialData.offset);
  const [loading, setLoading] = useState(false);

  const pageSize = 50;

  const fetchResults = useCallback(
    async (next: ResultsInitialFilters, nextOffset: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (next.season !== "all") params.set("season", next.season);
        if (next.month !== "all") params.set("month", next.month);
        if (next.discipline !== "all") params.set("discipline", next.discipline);
        if (next.gender !== "all") params.set("gender", next.gender);
        if (next.ageCategory !== "all")
          params.set("ageCategory", next.ageCategory);
        if (next.uciClass !== "all") params.set("uciClass", next.uciClass);
        if (next.search.trim()) params.set("search", next.search.trim());
        params.set("limit", String(pageSize));
        params.set("offset", String(nextOffset));

        const qs = params.toString();
        window.history.replaceState(null, "", qs ? `/results?${qs}` : "/results");

        const res = await fetch(`/api/results?${qs}`, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as ResultsResponseDto;
          setData(json);
        }
      } catch {
        // Keep current rows
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (searchDraft === filters.search) return;
    const timer = window.setTimeout(() => {
      const next = { ...filters, search: searchDraft };
      setFilters(next);
      setOffset(0);
      void fetchResults(next, 0);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const updateFilter = <K extends keyof ResultsInitialFilters>(
    key: K,
    value: ResultsInitialFilters[K]
  ) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    setOffset(0);
    void fetchResults(next, 0);
  };

  const resetFilters = () => {
    const next: ResultsInitialFilters = {
      season: "all",
      month: "all",
      discipline: "all",
      gender: "all",
      ageCategory: "all",
      uciClass: "all",
      search: "",
    };
    setSearchDraft("");
    setFilters(next);
    setOffset(0);
    void fetchResults(next, 0);
  };

  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Trophy className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("results.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("results.subtitle")}
          </p>
        </div>
        <span className="font-mono text-xs text-ink-secondary tnum">
          {t("common.resultsCount", { count: data.total })}
        </span>
      </div>

      {/* Filters */}
      <div className="rounded-md border border-line bg-surface p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8">
          <div className="relative col-span-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="results-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={t("calendar.searchPlaceholder")}
              className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>

          <select
            id="results-season"
            aria-label={t("calendar.season")}
            value={filters.season}
            onChange={(e) => updateFilter("season", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            {SEASONS.map((s) => (
              <option key={s} value={s}>
                {s === "all" ? `${t("calendar.season")}: ${t("common.all")}` : s}
              </option>
            ))}
          </select>

          <select
            id="results-month"
            aria-label={t("calendar.month")}
            value={filters.month}
            onChange={(e) => updateFilter("month", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">{t("calendar.allMonths")}</option>
            {Array.from({ length: 12 }, (_, i) => String(i + 1)).map((m) => (
              <option key={m} value={m}>
                {t(`calendar.months.${m}`)}
              </option>
            ))}
          </select>

          <select
            id="results-discipline"
            aria-label={t("calendar.discipline")}
            value={filters.discipline}
            onChange={(e) => updateFilter("discipline", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("calendar.discipline")}: ${t("common.all")}`}
            </option>
            <option value="road">{t("common.road")}</option>
            <option value="cyclocross">{t("common.cyclocross")}</option>
          </select>

          <select
            id="results-gender"
            aria-label={t("calendar.gender")}
            value={filters.gender}
            onChange={(e) => updateFilter("gender", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("calendar.gender")}: ${t("common.all")}`}
            </option>
            <option value="men">{t("common.men")}</option>
            <option value="women">{t("common.women")}</option>
          </select>

          <select
            id="results-uci-class"
            aria-label={t("calendar.uciClass")}
            value={filters.uciClass}
            onChange={(e) => updateFilter("uciClass", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 font-mono text-xs text-ink"
          >
            {UCI_CLASSES.map((c) => (
              <option key={c} value={c}>
                {c === "all" ? `${t("calendar.uciClass")}: ${t("common.all")}` : c}
              </option>
            ))}
          </select>

          <button
            type="button"
            id="results-reset-btn"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1 rounded border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("common.reset")}
          </button>
        </div>
      </div>

      {/* Results Table */}
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        {loading ? (
          <div className="border-b border-line bg-surface-subtle px-3 py-1.5 text-[11px] text-ink-muted">
            {t("common.loading")}
          </div>
        ) : null}

        {data.items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={t("results.noResultsFound")}
              onResetFilters={resetFilters}
              showSyncCta
            />
          </div>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[96px]">{t("common.date")}</th>
                  <th>{t("common.race")}</th>
                  <th className="w-[70px]">UCI</th>
                  <th>{t("results.winner")}</th>
                  <th>{t("results.second")}</th>
                  <th className="hidden xl:table-cell">{t("results.third")}</th>
                  <th className="w-[90px] text-right">{t("common.link")}</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((race) => (
                  <tr key={race.id}>
                    <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                      {formatDate(race.endDate, lang, { includeYear: true })}
                    </td>
                    <td>
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5">
                          <CountryBadge code={race.countryCode} compact />
                          <Link
                            href={`/races/${race.slug}`}
                            prefetch={false}
                            className="font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {race.name}
                          </Link>
                        </div>
                        <div className="flex items-center gap-1">
                          <DisciplineBadge discipline={race.discipline} compact />
                          <GenderAgeBadge
                            gender={race.gender}
                            ageCategory={race.ageCategory}
                            compact
                          />
                        </div>
                      </div>
                    </td>
                    <td>
                      <UciClassBadge uciClass={race.uciClass} />
                    </td>
                    <td>
                      <PodiumCell
                        entry={race.podium[0]}
                        medalClass="bg-amber-500"
                      />
                    </td>
                    <td>
                      <PodiumCell
                        entry={race.podium[1]}
                        medalClass="bg-slate-400"
                      />
                    </td>
                    <td className="hidden xl:table-cell">
                      <PodiumCell
                        entry={race.podium[2]}
                        medalClass="bg-amber-700"
                      />
                    </td>
                    <td className="text-right whitespace-nowrap">
                      <Link
                        href={`/races/${race.slug}`}
                        prefetch={false}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                      >
                        {t("results.fullResults")}
                        <ArrowRight className="h-3 w-3" />
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-line bg-surface-subtle/50 px-3 py-2 text-xs">
            <span className="font-mono text-ink-secondary tnum">
              {t("common.pageOf", { page: currentPage, total: totalPages })}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1 || loading}
                onClick={() => {
                  const nextOffset = Math.max(0, (currentPage - 2) * pageSize);
                  setOffset(nextOffset);
                  void fetchResults(filters, nextOffset);
                }}
                className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink disabled:opacity-40 hover:bg-surface-hover cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {t("common.previous")}
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages || loading}
                onClick={() => {
                  const nextOffset = currentPage * pageSize;
                  setOffset(nextOffset);
                  void fetchResults(filters, nextOffset);
                }}
                className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink disabled:opacity-40 hover:bg-surface-hover cursor-pointer"
              >
                {t("common.next")}
                <ChevronRight className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </div>
  );
}
