"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ExternalLink,
  Pencil,
  Plus,
  RotateCcw,
  Search,
  Tv,
} from "lucide-react";
import {
  COUNTRIES,
  POPULAR_TV_COUNTRIES,
  addDaysIso,
  formatDate,
  formatTime,
  getTodayIso,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge } from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { AccessTypePill } from "@/components/ui/TvBroadcastBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { TvBroadcastModal } from "@/components/tv/TvBroadcastModal";
import type {
  TvBroadcastDto,
  TvBroadcastWithRaceDto,
  TvScheduleResponseDto,
} from "@/lib/types";

export interface TvInitialFilters {
  countryCode: string;
  accessType: string;
  discipline: string;
  includePast: boolean;
  search: string;
}

interface TvGuideClientProps {
  initialData: TvScheduleResponseDto;
  initialFilters: TvInitialFilters;
  raceOptions: Array<{ id: number; name: string; startDate: string }>;
}

const COUNTRY_QUICK_LIST = [
  "all",
  ...POPULAR_TV_COUNTRIES,
  "EU",
] as const;

export function TvGuideClient({
  initialData,
  initialFilters,
  raceOptions,
}: TvGuideClientProps) {
  const { lang, timezone, defaultTvCountry, t } = useApp();

  const [data, setData] = useState<TvScheduleResponseDto>(initialData);
  const [filters, setFilters] = useState<TvInitialFilters>(initialFilters);
  const [searchDraft, setSearchDraft] = useState(initialFilters.search);
  const [loading, setLoading] = useState(false);

  const [modalOpen, setModalOpen] = useState(false);
  const [editingBroadcast, setEditingBroadcast] =
    useState<TvBroadcastDto | null>(null);

  const today = useMemo(() => getTodayIso(timezone), [timezone]);
  const tomorrow = useMemo(() => addDaysIso(today, 1), [today]);

  const fetchSchedule = useCallback(async (next: TvInitialFilters) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (next.countryCode && next.countryCode !== "all") {
        params.set("countryCode", next.countryCode);
      }
      if (next.accessType && next.accessType !== "all") {
        params.set("accessType", next.accessType);
      }
      if (next.discipline && next.discipline !== "all") {
        params.set("discipline", next.discipline);
      }
      if (next.includePast) {
        params.set("includePast", "true");
      }
      if (next.search.trim()) {
        params.set("search", next.search.trim());
      }
      params.set("limit", "250");

      const qs = params.toString();
      window.history.replaceState(null, "", qs ? `/tv?${qs}` : "/tv");

      const res = await fetch(`/api/tv?${qs}`, { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as TvScheduleResponseDto;
        setData(json);
      }
    } catch {
      // Keep current rows
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (searchDraft === filters.search) return;
    const timer = window.setTimeout(() => {
      const next = { ...filters, search: searchDraft };
      setFilters(next);
      void fetchSchedule(next);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const updateFilter = <K extends keyof TvInitialFilters>(
    key: K,
    value: TvInitialFilters[K]
  ) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    void fetchSchedule(next);
  };

  const resetFilters = () => {
    const next: TvInitialFilters = {
      countryCode: defaultTvCountry || "DE",
      accessType: "all",
      discipline: "all",
      includePast: false,
      search: "",
    };
    setSearchDraft("");
    setFilters(next);
    void fetchSchedule(next);
  };

  // Merge standard country options with dynamically available countries
  const countryOptions = useMemo(() => {
    const seen = new Set<string>(COUNTRY_QUICK_LIST);
    const extras = data.availableCountries
      .map((c) => c.code.toUpperCase())
      .filter((code) => !seen.has(code));
    return [...COUNTRY_QUICK_LIST, ...extras];
  }, [data.availableCountries]);

  // Group schedule by date (YYYY-MM-DD)
  const groupedByDay = useMemo(() => {
    const map = new Map<string, TvBroadcastWithRaceDto[]>();
    for (const item of data.items) {
      const list = map.get(item.date) ?? [];
      list.push(item);
      map.set(item.date, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [data.items]);

  const openAddModal = () => {
    setEditingBroadcast(null);
    setModalOpen(true);
  };

  const openEditModal = (broadcast: TvBroadcastDto) => {
    setEditingBroadcast(broadcast);
    setModalOpen(true);
  };

  return (
    <div className="space-y-4">
      {/* Header Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Tv
              className="h-5 w-5 text-emerald-600 dark:text-emerald-400"
              aria-hidden="true"
            />
            {t("tv.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("tv.subtitle")} ·{" "}
            <span className="font-mono text-[11px]">{timezone}</span>
          </p>
        </div>

        <button
          type="button"
          id="tv-add-btn"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright transition-colors cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5" />
          {t("tv.addManual")}
        </button>
      </div>

      {/* Filter Bar */}
      <div className="space-y-2.5 rounded-md border border-line bg-surface p-3">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 md:grid-cols-5">
          {/* Search */}
          <div className="relative md:col-span-2">
            <Search
              className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted"
              aria-hidden="true"
            />
            <input
              id="tv-search-input"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={t("tv.searchPlaceholder")}
              className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>

          {/* Country */}
          <select
            id="tv-country-filter"
            aria-label={t("tv.countryFilter")}
            value={filters.countryCode}
            onChange={(e) => updateFilter("countryCode", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            {countryOptions.map((code) => (
              <option key={code} value={code}>
                {code === "all"
                  ? t("tv.allCountries")
                  : `${code} · ${COUNTRIES[code] ? (lang === "en" ? COUNTRIES[code].nameEn : COUNTRIES[code].nameDe) : code}`}
              </option>
            ))}
          </select>

          {/* Discipline */}
          <select
            id="tv-discipline-filter"
            aria-label={t("tv.disciplineFilter")}
            value={filters.discipline}
            onChange={(e) => updateFilter("discipline", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink"
          >
            <option value="all">
              {`${t("tv.disciplineFilter")}: ${t("common.all")}`}
            </option>
            <option value="road">{t("common.road")}</option>
            <option value="cyclocross">{t("common.cyclocross")}</option>
          </select>

          {/* Include Past + Reset */}
          <div className="flex items-center gap-2">
            <label
              htmlFor="tv-include-past"
              className="flex flex-1 items-center gap-1.5 rounded border border-line bg-surface-subtle px-2 py-1.5 text-xs text-ink cursor-pointer select-none"
            >
              <input
                id="tv-include-past"
                type="checkbox"
                checked={filters.includePast}
                onChange={(e) => updateFilter("includePast", e.target.checked)}
                className="accent-amber-600"
              />
              <span className="truncate">{t("tv.includePast")}</span>
            </label>
            <button
              type="button"
              id="tv-reset-btn"
              onClick={resetFilters}
              title={t("common.resetFilters")}
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded border border-line bg-surface text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        {/* Access Type Filter Pills + Count */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
          <div
            role="group"
            aria-label={t("tv.accessTypeFilter")}
            className="flex flex-wrap items-center gap-1"
          >
            {(
              [
                ["all", t("tv.allAccessTypes")],
                ["free", t("tv.accessTypes.free")],
                ["pay", t("tv.accessTypes.pay")],
                ["stream", t("tv.accessTypes.stream")],
                ["freemium", t("tv.accessTypes.freemium")],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                id={`tv-access-${val}`}
                onClick={() => updateFilter("accessType", val)}
                className={`rounded border px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                  filters.accessType === val
                    ? val === "free"
                      ? "border-emerald-600 bg-emerald-600 text-white"
                      : "border-accent bg-accent text-white"
                    : "border-line bg-surface-subtle text-ink-secondary hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2 text-xs text-ink-muted">
            {loading ? <span>{t("common.loading")}</span> : null}
            <span className="font-mono tnum">
              {t("common.resultsCount", { count: data.total })}
            </span>
          </div>
        </div>
      </div>

      {/* Schedule Grouped by Day */}
      {groupedByDay.length === 0 ? (
        <EmptyState
          title={t("tv.noBroadcasts")}
          description={t("tv.preservedOnSync")}
          onResetFilters={
            filters.countryCode !== "all" ||
            filters.accessType !== "all" ||
            filters.search.trim().length > 0
              ? () => {
                  const allNext: TvInitialFilters = {
                    countryCode: "all",
                    accessType: "all",
                    discipline: "all",
                    includePast: true,
                    search: "",
                  };
                  setSearchDraft("");
                  setFilters(allNext);
                  void fetchSchedule(allNext);
                }
              : undefined
          }
          showSyncCta
        />
      ) : (
        <div className="space-y-4">
          {groupedByDay.map(([dateStr, items]) => {
            const isToday = dateStr === today;
            const isTomorrow = dateStr === tomorrow;

            return (
              <section
                key={dateStr}
                className="overflow-hidden rounded-md border border-line bg-surface"
              >
                <div className="flex items-center justify-between border-b border-line bg-surface-subtle/70 px-3 py-2">
                  <div className="flex items-center gap-2">
                    <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                      {formatDate(dateStr, lang, {
                        includeWeekday: true,
                        includeYear: true,
                      })}
                    </h2>
                    {isToday ? (
                      <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        {t("common.today")}
                      </span>
                    ) : isTomorrow ? (
                      <span className="rounded bg-accent-soft px-1.5 py-0.5 text-[10px] font-semibold uppercase text-accent-ink dark:text-amber-300">
                        {t("common.tomorrow")}
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono text-[11px] text-ink-muted tnum">
                    {items.length} · {timezone}
                  </span>
                </div>

                <div className="ucs-scroll">
                  <table className="ucs-table">
                    <thead>
                      <tr>
                        <th className="w-[118px]">{t("tv.broadcastTime")}</th>
                        <th>{t("common.race")}</th>
                        <th className="w-[74px]">{t("common.country")}</th>
                        <th>{t("tv.broadcaster")}</th>
                        <th className="w-[92px]">{t("tv.accessTypeFilter")}</th>
                        <th className="w-[150px]">{t("common.link")}</th>
                        <th className="w-[46px] text-right">{t("common.edit")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {items.map((item) => {
                        const start = item.startTimeUtc
                          ? formatTime(item.startTimeUtc, timezone, lang)
                          : null;
                        const end = item.endTimeUtc
                          ? formatTime(item.endTimeUtc, timezone, lang)
                          : null;
                        const windowLabel =
                          start && end ? `${start} – ${end}` : start || "—";

                        return (
                          <tr key={item.id}>
                            <td className="font-mono text-[12px] font-semibold text-ink whitespace-nowrap tnum">
                              {windowLabel}
                            </td>
                            <td>
                              <div className="flex flex-wrap items-center gap-1.5">
                                {item.raceSlug ? (
                                  <Link
                                    href={`/races/${item.raceSlug}`}
                                    prefetch={false}
                                    className="font-semibold text-ink hover:text-accent hover:underline"
                                  >
                                    {item.raceName}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-ink">
                                    {item.raceName}
                                  </span>
                                )}
                                {item.uciClass ? (
                                  <UciClassBadge uciClass={item.uciClass} />
                                ) : null}
                                {item.discipline ? (
                                  <DisciplineBadge
                                    discipline={item.discipline}
                                    compact
                                  />
                                ) : null}
                              </div>
                              {item.stageName || item.notes ? (
                                <div className="mt-0.5 text-[11px] text-ink-muted">
                                  {item.stageName ? (
                                    <span>{item.stageName}</span>
                                  ) : null}
                                  {item.stageName && item.notes ? " · " : null}
                                  {item.notes ? <span>{item.notes}</span> : null}
                                </div>
                              ) : null}
                            </td>
                            <td>
                              <CountryBadge
                                code={item.countryCode}
                                nameFallback={item.countryName}
                                compact
                              />
                            </td>
                            <td>
                              <div className="flex items-center gap-1.5">
                                <span className="font-medium text-ink">
                                  {item.broadcaster}
                                </span>
                                {item.isManual ? (
                                  <span className="rounded border border-amber-500/40 bg-accent-soft px-1 py-px font-mono text-[9.5px] font-semibold text-accent-ink dark:text-amber-300">
                                    {t("tv.manualBadge")}
                                  </span>
                                ) : null}
                              </div>
                            </td>
                            <td>
                              <AccessTypePill accessType={item.accessType} />
                            </td>
                            <td>
                              <div className="flex flex-wrap items-center gap-2 text-[11px]">
                                {item.streamUrl ? (
                                  <a
                                    href={item.streamUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                                  >
                                    {t("tv.watchLive")}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : null}
                                {item.guideUrl ? (
                                  <a
                                    href={item.guideUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1 text-ink-secondary hover:text-accent hover:underline"
                                  >
                                    {t("tv.tvGuide")}
                                    <ExternalLink className="h-3 w-3" />
                                  </a>
                                ) : null}
                                {!item.streamUrl && !item.guideUrl ? (
                                  <span className="text-ink-muted">—</span>
                                ) : null}
                              </div>
                            </td>
                            <td className="text-right">
                              <button
                                type="button"
                                onClick={() => openEditModal(item)}
                                aria-label={`${t("tv.editBroadcast")} ${item.broadcaster}`}
                                className="inline-flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })}
        </div>
      )}

      <TvBroadcastModal
        isOpen={modalOpen}
        onClose={() => setModalOpen(false)}
        onSaved={() => void fetchSchedule(filters)}
        initialBroadcast={editingBroadcast}
        raceOptions={raceOptions}
      />
    </div>
  );
}
