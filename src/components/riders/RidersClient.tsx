"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, RotateCcw, Search, Star, Users } from "lucide-react";
import { COUNTRIES, formatNumber, formatPoints } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge, GenderAgeBadge } from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import type { RidersResponseDto } from "@/lib/types";

export interface RidersInitialFilters {
  search: string;
  discipline: string;
  gender: string;
  nationality: string;
}

interface RidersClientProps {
  initialData: RidersResponseDto;
  initialFilters: RidersInitialFilters;
}

const POPULAR_NATIONS = [
  "all",
  "BE",
  "NL",
  "FR",
  "IT",
  "ES",
  "DE",
  "SI",
  "DK",
  "GB",
  "CH",
  "AT",
  "AU",
  "US",
  "NO",
  "CO",
  "PL",
  "PT",
  "CA",
] as const;

export function RidersClient({
  initialData,
  initialFilters,
}: RidersClientProps) {
  const { lang, t } = useApp();

  const [data, setData] = useState<RidersResponseDto>(initialData);
  const [filters, setFilters] = useState<RidersInitialFilters>(initialFilters);
  const [searchDraft, setSearchDraft] = useState(initialFilters.search);
  const [offset, setOffset] = useState(initialData.offset);
  const [loading, setLoading] = useState(false);

  const pageSize = 50;

  const fetchRiders = useCallback(
    async (next: RidersInitialFilters, nextOffset: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (next.search.trim()) params.set("search", next.search.trim());
        if (next.discipline !== "all") params.set("discipline", next.discipline);
        if (next.gender !== "all") params.set("gender", next.gender);
        if (next.nationality !== "all")
          params.set("nationality", next.nationality);
        params.set("limit", String(pageSize));
        params.set("offset", String(nextOffset));

        const qs = params.toString();
        window.history.replaceState(null, "", qs ? `/riders?${qs}` : "/riders");

        const res = await fetch(`/api/riders?${qs}`, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as RidersResponseDto;
          setData(json);
        }
      } catch {
        // Keep current state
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
      void fetchRiders(next, 0);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const updateFilter = <K extends keyof RidersInitialFilters>(
    key: K,
    value: RidersInitialFilters[K]
  ) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    setOffset(0);
    void fetchRiders(next, 0);
  };

  const resetFilters = () => {
    const next: RidersInitialFilters = {
      search: "",
      discipline: "all",
      gender: "all",
      nationality: "all",
    };
    setSearchDraft("");
    setFilters(next);
    setOffset(0);
    void fetchRiders(next, 0);
  };

  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Users className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("riders.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("riders.subtitle")}
          </p>
        </div>
        <span className="font-mono text-xs text-ink-secondary tnum">
          {t("common.resultsCount", { count: data.total })}
        </span>
      </div>

      {/* Filters */}
      <div className="rounded-md border border-line bg-surface p-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-6">
          <div className="relative md:col-span-2">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
            <input
              id="riders-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={t("riders.searchPlaceholder")}
              className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>

          <select
            id="riders-discipline"
            aria-label={t("riders.discipline")}
            value={filters.discipline}
            onChange={(e) => updateFilter("discipline", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("riders.discipline")}: ${t("common.all")}`}
            </option>
            <option value="road">{t("common.road")}</option>
            <option value="cyclocross">{t("common.cyclocross")}</option>
          </select>

          <select
            id="riders-gender"
            aria-label={t("riders.gender")}
            value={filters.gender}
            onChange={(e) => updateFilter("gender", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("riders.gender")}: ${t("common.all")}`}
            </option>
            <option value="men">{t("common.men")}</option>
            <option value="women">{t("common.women")}</option>
          </select>

          <select
            id="riders-nationality"
            aria-label={t("riders.nationality")}
            value={filters.nationality}
            onChange={(e) => updateFilter("nationality", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            {POPULAR_NATIONS.map((code) => (
              <option key={code} value={code}>
                {code === "all"
                  ? `${t("riders.nationality")}: ${t("common.all")}`
                  : `${code} · ${COUNTRIES[code] ? (lang === "en" ? COUNTRIES[code].nameEn : COUNTRIES[code].nameDe) : code}`}
              </option>
            ))}
          </select>

          <button
            type="button"
            id="riders-reset-btn"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1 rounded border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("common.reset")}
          </button>
        </div>
      </div>

      {/* Riders Table */}
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        {loading ? (
          <div className="border-b border-line bg-surface-subtle px-3 py-1.5 text-[11px] text-ink-muted">
            {t("common.loading")}
          </div>
        ) : null}

        {data.items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={t("riders.noRiders")}
              onResetFilters={resetFilters}
              showSyncCta
            />
          </div>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[74px] text-right">{t("riders.uciRoadRank")}</th>
                  <th className="w-[74px] text-right">{t("riders.uciCxRank")}</th>
                  <th>{t("common.rider")}</th>
                  <th className="w-[62px]">{t("common.nation")}</th>
                  <th>{t("common.team")}</th>
                  <th className="w-[125px]">{t("riders.discipline")}</th>
                  <th className="w-[72px] text-right">{t("riders.careerWins")}</th>
                  <th className="w-[36px] text-center" aria-label={t("nav.watchlist")}>
                    <Star className="mx-auto h-3 w-3" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((rider) => (
                  <tr key={rider.id}>
                    <td className="text-right font-mono text-xs tnum whitespace-nowrap">
                      {rider.uciRoadRank ? (
                        <div>
                          <span className="font-bold text-ink">
                            #{rider.uciRoadRank}
                          </span>
                          {rider.uciRoadPoints ? (
                            <span className="ml-1 text-[10.5px] text-ink-muted">
                              ({formatPoints(rider.uciRoadPoints, lang)})
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td className="text-right font-mono text-xs tnum whitespace-nowrap">
                      {rider.uciCxRank ? (
                        <div>
                          <span className="font-bold text-ink">
                            #{rider.uciCxRank}
                          </span>
                          {rider.uciCxPoints ? (
                            <span className="ml-1 text-[10.5px] text-ink-muted">
                              ({formatPoints(rider.uciCxPoints, lang)})
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="text-ink-muted">—</span>
                      )}
                    </td>
                    <td>
                      <Link
                        href={`/riders/${rider.slug}`}
                        prefetch={false}
                        className="font-semibold text-ink hover:text-accent hover:underline"
                      >
                        {rider.fullName}
                      </Link>
                      {rider.specialty ? (
                        <span className="ml-2 text-[11px] text-ink-muted">
                          {rider.specialty}
                        </span>
                      ) : null}
                    </td>
                    <td>
                      <CountryBadge code={rider.nationality} compact />
                    </td>
                    <td className="text-ink-secondary">
                      {rider.teamSlug && rider.teamName ? (
                        <Link
                          href={`/teams/${rider.teamSlug}`}
                          prefetch={false}
                          className="hover:text-accent hover:underline"
                        >
                          {rider.teamName}
                        </Link>
                      ) : (
                        <span>{rider.teamName || "—"}</span>
                      )}
                    </td>
                    <td>
                      <div className="flex flex-wrap items-center gap-1">
                        {rider.disciplines.map((d) => (
                          <DisciplineBadge key={d} discipline={d} compact />
                        ))}
                        <GenderAgeBadge gender={rider.gender} compact />
                      </div>
                    </td>
                    <td className="text-right font-mono text-xs font-semibold text-ink tnum">
                      {rider.careerWins > 0
                        ? formatNumber(rider.careerWins, lang)
                        : "—"}
                    </td>
                    <td className="text-center">
                      <WatchlistButton
                        entityType="rider"
                        entitySlug={rider.slug}
                        entityName={rider.fullName}
                        meta={{
                          nationality: rider.nationality,
                          teamName: rider.teamName,
                        }}
                      />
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
                  void fetchRiders(filters, nextOffset);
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
                  void fetchRiders(filters, nextOffset);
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
