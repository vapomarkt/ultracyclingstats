"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Calendar, ChevronLeft, ChevronRight, RotateCcw, Search, Star } from "lucide-react";
import {
  COUNTRIES,
  POPULAR_TV_COUNTRIES,
  formatDate,
  formatDateRange,
  formatDistance,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import {
  DisciplineBadge,
  GenderAgeBadge,
  RaceStatusBadge,
} from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { RouteProfileSvg } from "@/components/ui/RouteProfileSvg";
import { TvBroadcastBadge } from "@/components/ui/TvBroadcastBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import type { CalendarResponseDto } from "@/lib/types";

export interface CalendarInitialFilters {
  season: string;
  month: string;
  discipline: string;
  gender: string;
  ageCategory: string;
  uciClass: string;
  countryCode: string;
  tvOnly: boolean;
  tvCountry: string;
  search: string;
}

interface CalendarClientProps {
  initialData: CalendarResponseDto;
  initialFilters: CalendarInitialFilters;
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

const RACE_COUNTRIES = [
  "all",
  "FR",
  "BE",
  "IT",
  "ES",
  "NL",
  "DE",
  "CH",
  "AT",
  "GB",
  "DK",
  "NO",
  "PL",
  "PT",
  "LU",
  "SI",
  "US",
  "AU",
  "AE",
  "OM",
] as const;

export function CalendarClient({
  initialData,
  initialFilters,
}: CalendarClientProps) {
  const { lang, defaultTvCountry, t } = useApp();

  const [data, setData] = useState<CalendarResponseDto>(initialData);
  const [filters, setFilters] = useState<CalendarInitialFilters>(initialFilters);
  const [offset, setOffset] = useState<number>(initialData.offset);
  const [loading, setLoading] = useState(false);

  const pageSize = 75;

  const fetchCalendar = useCallback(
    async (nextFilters: CalendarInitialFilters, nextOffset: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (nextFilters.season !== "all") params.set("season", nextFilters.season);
        if (nextFilters.month !== "all") params.set("month", nextFilters.month);
        if (nextFilters.discipline !== "all")
          params.set("discipline", nextFilters.discipline);
        if (nextFilters.gender !== "all") params.set("gender", nextFilters.gender);
        if (nextFilters.ageCategory !== "all")
          params.set("ageCategory", nextFilters.ageCategory);
        if (nextFilters.uciClass !== "all")
          params.set("uciClass", nextFilters.uciClass);
        if (nextFilters.countryCode !== "all")
          params.set("countryCode", nextFilters.countryCode);
        if (nextFilters.tvOnly) params.set("tvOnly", "true");
        if (nextFilters.tvCountry && nextFilters.tvCountry !== "all") {
          params.set("tvCountry", nextFilters.tvCountry);
        }
        if (nextFilters.search.trim()) {
          params.set("search", nextFilters.search.trim());
        }
        params.set("limit", String(pageSize));
        params.set("offset", String(nextOffset));

        // Update browser URL cleanly without full navigation flash
        const qs = params.toString();
        window.history.replaceState(null, "", qs ? `/calendar?${qs}` : "/calendar");

        const res = await fetch(`/api/calendar?${qs}`, { cache: "no-store" });
        if (res.ok) {
          const json = (await res.json()) as CalendarResponseDto;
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

  // Debounce text search
  const [searchDraft, setSearchDraft] = useState(initialFilters.search);
  useEffect(() => {
    if (searchDraft === filters.search) return;
    const timer = window.setTimeout(() => {
      const updated = { ...filters, search: searchDraft };
      setFilters(updated);
      setOffset(0);
      void fetchCalendar(updated, 0);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const updateFilter = <K extends keyof CalendarInitialFilters>(
    key: K,
    value: CalendarInitialFilters[K]
  ) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    setOffset(0);
    void fetchCalendar(next, 0);
  };

  const resetFilters = () => {
    const reset: CalendarInitialFilters = {
      season: "all",
      month: "all",
      discipline: "all",
      gender: "all",
      ageCategory: "all",
      uciClass: "all",
      countryCode: "all",
      tvOnly: false,
      tvCountry: defaultTvCountry || "DE",
      search: "",
    };
    setSearchDraft("");
    setFilters(reset);
    setOffset(0);
    void fetchCalendar(reset, 0);
  };

  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;

  const goToPage = (page: number) => {
    const nextOffset = Math.max(0, (page - 1) * pageSize);
    setOffset(nextOffset);
    void fetchCalendar(filters, nextOffset);
  };

  return (
    <div className="space-y-4">
      {/* Page Heading */}
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Calendar className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("calendar.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("calendar.subtitle")}
          </p>
        </div>
        <span className="font-mono text-xs text-ink-secondary tnum">
          {t("common.resultsCount", { count: data.total })}
        </span>
      </div>

      {/* Filter Bar */}
      <div className="rounded-md border border-line bg-surface p-3">
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
          {/* Search */}
          <div className="relative col-span-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="calendar-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={t("calendar.searchPlaceholder")}
              className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>

          {/* Season */}
          <select
            id="calendar-season"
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

          {/* Month */}
          <select
            id="calendar-month"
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

          {/* Discipline */}
          <select
            id="calendar-discipline"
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

          {/* Gender */}
          <select
            id="calendar-gender"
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

          {/* Age Category */}
          <select
            id="calendar-age"
            aria-label={t("calendar.ageCategory")}
            value={filters.ageCategory}
            onChange={(e) => updateFilter("ageCategory", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("calendar.ageCategory")}: ${t("common.all")}`}
            </option>
            <option value="elite">{t("common.elite")}</option>
            <option value="u23">{t("common.u23")}</option>
            <option value="junior">{t("common.junior")}</option>
          </select>

          {/* UCI Class */}
          <select
            id="calendar-uci-class"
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

          {/* Country */}
          <select
            id="calendar-country"
            aria-label={t("calendar.country")}
            value={filters.countryCode}
            onChange={(e) => updateFilter("countryCode", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            {RACE_COUNTRIES.map((code) => (
              <option key={code} value={code}>
                {code === "all"
                  ? `${t("calendar.country")}: ${t("common.all")}`
                  : `${code} · ${COUNTRIES[code] ? (lang === "en" ? COUNTRIES[code].nameEn : COUNTRIES[code].nameDe) : code}`}
              </option>
            ))}
          </select>

          {/* TV Country */}
          <select
            id="calendar-tv-country"
            aria-label={t("calendar.tvCountry")}
            value={filters.tvCountry}
            onChange={(e) => updateFilter("tvCountry", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("calendar.tvCountry")}: ${t("common.all")}`}
            </option>
            {POPULAR_TV_COUNTRIES.map((code) => (
              <option key={code} value={code}>
                {`TV: ${code}`}
              </option>
            ))}
          </select>

          {/* TV Only Toggle */}
          <label
            htmlFor="calendar-tv-only"
            className="col-span-2 inline-flex items-center gap-2 rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink cursor-pointer select-none sm:col-span-1"
          >
            <input
              id="calendar-tv-only"
              type="checkbox"
              checked={filters.tvOnly}
              onChange={(e) => updateFilter("tvOnly", e.target.checked)}
              className="shrink-0 accent-amber-600"
            />
            <span className="leading-tight whitespace-normal">{t("calendar.tvOnly")}</span>
          </label>

          {/* Reset */}
          <button
            type="button"
            id="calendar-reset-btn"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1.5 rounded border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("common.reset")}
          </button>
        </div>
      </div>

      {/* Data-Dense Calendar Table */}
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        {loading ? (
          <div className="border-b border-line bg-surface-subtle px-3 py-1.5 text-[11px] text-ink-muted">
            {t("common.loading")}
          </div>
        ) : null}

        {data.items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={t("calendar.noRacesFound")}
              onResetFilters={resetFilters}
              showSyncCta
            />
          </div>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[140px]">{t("calendar.dateRange")}</th>
                  <th>{t("common.race")}</th>
                  <th className="w-[62px]">{t("common.country")}</th>
                  <th className="w-[116px]">{t("calendar.discipline")}</th>
                  <th className="w-[74px]">UCI</th>
                  <th className="w-[120px]">
                    {t("common.stages")} / km
                  </th>
                  <th>
                    TV ({filters.tvCountry === "all" ? t("common.all") : filters.tvCountry})
                  </th>
                  <th className="w-[165px]">
                    {t("calendar.winner")} / {t("common.status")}
                  </th>
                  <th className="w-[36px] text-center" aria-label={t("nav.watchlist")}>
                    <Star className="mx-auto h-3 w-3" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((race) => {
                  const tvList =
                    filters.tvCountry === "all"
                      ? race.broadcasts
                      : race.countryBroadcasts;

                  return (
                    <tr key={race.id}>
                      <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                        {race.startDate === race.endDate
                          ? formatDate(race.startDate, lang, { includeYear: true })
                          : formatDateRange(race.startDate, race.endDate, lang)}
                      </td>

                      <td>
                        <div className="flex flex-col">
                          <Link
                            href={`/races/${race.slug}`}
                            prefetch={false}
                            className="font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {race.name}
                          </Link>
                          {race.location ? (
                            <span className="text-[11px] text-ink-muted">
                              {race.location}
                            </span>
                          ) : null}
                        </div>
                      </td>

                      <td>
                        <CountryBadge
                          code={race.countryCode}
                          nameFallback={race.countryName}
                          compact
                        />
                      </td>

                      <td>
                        <div className="flex items-center gap-1">
                          <DisciplineBadge
                            discipline={race.discipline}
                            compact
                          />
                          <GenderAgeBadge
                            gender={race.gender}
                            ageCategory={race.ageCategory}
                            compact
                          />
                        </div>
                      </td>

                      <td>
                        <UciClassBadge uciClass={race.uciClass} />
                      </td>

                      <td className="whitespace-nowrap">
                        <div className="flex items-center gap-2 font-mono text-[11.5px] text-ink-secondary tnum">
                          {race.isStageRace ? (
                            <span>{race.stageCount} Et.</span>
                          ) : race.distanceKm ? (
                            <span>{formatDistance(race.distanceKm, lang)}</span>
                          ) : (
                            <span>1d</span>
                          )}
                          {race.profileType ? (
                            <RouteProfileSvg
                              profileType={race.profileType}
                              variant="icon"
                            />
                          ) : null}
                        </div>
                      </td>

                      <td>
                        {tvList.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {tvList.slice(0, 2).map((b) => (
                              <TvBroadcastBadge
                                key={b.id}
                                broadcast={b}
                                showCountry={filters.tvCountry === "all"}
                                showTime={false}
                                compact
                              />
                            ))}
                            {tvList.length > 2 ? (
                              <span className="font-mono text-[10.5px] text-ink-muted">
                                +{tvList.length - 2}
                              </span>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-ink-muted">—</span>
                        )}
                      </td>

                      <td>
                        {race.winnerName ? (
                          <div className="flex items-center gap-1.5 text-xs">
                            <span
                              className="h-2 w-2 shrink-0 rounded-full bg-amber-500"
                              aria-hidden="true"
                            />
                            {race.winnerSlug ? (
                              <Link
                                href={`/riders/${race.winnerSlug}`}
                                prefetch={false}
                                className="truncate max-w-[140px] font-medium text-ink hover:text-accent hover:underline"
                              >
                                {race.winnerName}
                              </Link>
                            ) : (
                              <span className="truncate max-w-[140px] font-medium text-ink">
                                {race.winnerName}
                              </span>
                            )}
                          </div>
                        ) : (
                          <RaceStatusBadge
                            status={race.status}
                            isToday={race.isToday}
                          />
                        )}
                      </td>

                      <td className="text-center">
                        <WatchlistButton
                          entityType="race"
                          entitySlug={race.slug}
                          entityName={race.name}
                          meta={{
                            startDate: race.startDate,
                            uciClass: race.uciClass,
                          }}
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        {/* Pagination */}
        {totalPages > 1 ? (
          <div className="flex items-center justify-between border-t border-line bg-surface-subtle/50 px-3 py-2 text-xs">
            <span className="font-mono text-ink-secondary tnum">
              {t("common.pageOf", { page: currentPage, total: totalPages })}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={currentPage <= 1 || loading}
                onClick={() => goToPage(currentPage - 1)}
                className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink disabled:opacity-40 hover:bg-surface-hover cursor-pointer"
              >
                <ChevronLeft className="h-3.5 w-3.5" />
                {t("common.previous")}
              </button>
              <button
                type="button"
                disabled={currentPage >= totalPages || loading}
                onClick={() => goToPage(currentPage + 1)}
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
