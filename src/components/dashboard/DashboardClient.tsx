"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Calendar,
  Database,
  Radio,
  RefreshCw,
  Star,
  Trophy,
  Tv,
} from "lucide-react";
import {
  COUNTRIES,
  formatCountdown,
  formatDate,
  formatDateRange,
  formatGapSeconds,
  formatNumber,
  formatPoints,
  formatRelativeTime,
  formatTime,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import {
  DisciplineBadge,
  GenderAgeBadge,
  RaceStatusBadge,
} from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { TvBroadcastBadge } from "@/components/ui/TvBroadcastBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import type { DashboardDataDto, UciRankingDto } from "@/lib/types";

export interface DashboardRankingTabs {
  roadMen: { riders: UciRankingDto[]; teams: UciRankingDto[] };
  roadWomen: { riders: UciRankingDto[]; teams: UciRankingDto[] };
  cxMen: { riders: UciRankingDto[]; teams: UciRankingDto[] };
  cxWomen: { riders: UciRankingDto[]; teams: UciRankingDto[] };
}

interface DashboardClientProps {
  initialData: DashboardDataDto;
  initialRankings: DashboardRankingTabs;
}

type QuickFilterKey = "all" | "road" | "cyclocross" | "men" | "women";
type RankingTabKey = "roadMen" | "roadWomen" | "cxMen" | "cxWomen";

const TV_COUNTRY_OPTIONS = [
  "DE",
  "AT",
  "CH",
  "BE",
  "NL",
  "FR",
  "GB",
  "IT",
  "ES",
  "US",
  "INT",
  "ALL",
] as const;

export function DashboardClient({
  initialData,
  initialRankings,
}: DashboardClientProps) {
  const { lang, timezone, defaultTvCountry, setLiveCount, t } = useApp();

  const [data, setData] = useState<DashboardDataDto>(initialData);
  const [quickFilter, setQuickFilter] = useState<QuickFilterKey>("all");
  const [tvCountryOverride, setTvCountryOverride] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [rankingTab, setRankingTab] = useState<RankingTabKey>("roadMen");
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const tvCountry =
    tvCountryOverride ?? defaultTvCountry ?? initialData.countryCode ?? "DE";

  // Sync live count into header context
  useEffect(() => {
    setLiveCount(data.liveCount);
  }, [data.liveCount, setLiveCount]);

  // Update countdowns every minute
  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 60_000);
    return () => window.clearInterval(id);
  }, []);

  // Fetch filtered dashboard data when quickFilter or tvCountry changes
  const fetchDashboard = async (
    nextFilter: QuickFilterKey,
    nextCountry: string
  ) => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (nextCountry && nextCountry !== "ALL") {
        params.set("countryCode", nextCountry);
      }
      if (nextFilter === "road" || nextFilter === "cyclocross") {
        params.set("discipline", nextFilter);
      } else if (nextFilter === "men" || nextFilter === "women") {
        params.set("gender", nextFilter);
      }
      const res = await fetch(`/api/dashboard?${params.toString()}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const next = (await res.json()) as DashboardDataDto;
        setData(next);
      }
    } catch {
      // Keep current state cleanly
    } finally {
      setLoading(false);
    }
  };

  const handleQuickFilter = (key: QuickFilterKey) => {
    setQuickFilter(key);
    void fetchDashboard(key, tvCountry);
  };

  const handleTvCountryChange = (code: string) => {
    setTvCountryOverride(code);
    void fetchDashboard(quickFilter, code);
  };

  const activeRanking = initialRankings[rankingTab];
  const fallbackRiders =
    activeRanking.riders.length > 0
      ? activeRanking.riders
      : data.topRankings[rankingTab];

  const hasAnyData =
    data.lastSync.counts.races > 0 ||
    data.lastSync.counts.riders > 0 ||
    data.lastSync.counts.uciRankings > 0;

  return (
    <div className="space-y-4">
      {/* Compact Editorial Command Bar (Data-First — No Marketing Fluff) */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <h1 className="text-lg font-bold tracking-tight text-ink sm:text-xl">
            {t("dashboard.heroTitle")}
          </h1>
          <span className="text-xs text-ink-secondary">
            {t("dashboard.heroSubtitle")}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data.liveCount > 0 ? (
            <Link
              href="/live"
              className="inline-flex items-center gap-1.5 rounded border border-red-600/40 bg-red-600/12 px-2.5 py-1 text-xs font-semibold text-red-700 hover:bg-red-600/18 dark:border-red-500/40 dark:bg-red-500/20 dark:text-red-300"
            >
              <span className="ucs-live-dot h-2 w-2 rounded-full bg-red-600 dark:bg-red-400" />
              <span>{t("dashboard.liveActiveCount", { count: data.liveCount })}</span>
            </Link>
          ) : null}
          <span className="font-mono text-[11px] text-ink-muted tnum">
            {formatDate(data.today, lang, { includeWeekday: true })} · {timezone}
          </span>
        </div>
      </div>

      {/* Empty DB Welcome Banner when unpopulated */}
      {!hasAnyData ? (
        <EmptyState
          title={
            lang === "en"
              ? "Database is currently empty"
              : "Datenbank ist aktuell noch leer"
          }
          description={
            lang === "en"
              ? "Run a live sync from Domestique, Cyclocross24, FirstCycling, UCI & Radsport-News to populate races, results, UCI rankings, and international TV schedules."
              : "Starte eine Synchronisation mit Domestique, Cyclocross24, FirstCycling, UCI & Radsport-News, um Rennkalender, Ergebnisse, UCI-Rankings und TV-Zeiten zu laden."
          }
          showSyncCta
        />
      ) : null}

      {/* TOP FULL-WIDTH MODULE: Today & Next Races */}
      <section
        aria-labelledby="dashboard-upcoming-heading"
        className="overflow-hidden rounded-md border border-line bg-surface"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-accent" aria-hidden="true" />
            <h2
              id="dashboard-upcoming-heading"
              className="text-xs font-bold uppercase tracking-wider text-ink"
            >
              {t("dashboard.todayAndNext7Days")}
            </h2>
            <span className="rounded bg-surface px-1.5 py-0.5 font-mono text-[11px] text-ink-muted border border-line tnum">
              {data.upcomingRaces.length}
            </span>
            {loading ? (
              <span className="text-[11px] text-ink-muted">
                {t("common.loading")}
              </span>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Quick Discipline / Gender Pills */}
            <div
              role="group"
              aria-label={t("dashboard.quickFilters")}
              className="inline-flex items-center rounded border border-line bg-surface p-0.5 text-[11px]"
            >
              {(
                [
                  ["all", t("common.all")],
                  ["road", t("common.road")],
                  ["cyclocross", t("common.cyclocross")],
                  ["men", t("common.men")],
                  ["women", t("common.women")],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  id={`dashboard-filter-${key}`}
                  onClick={() => handleQuickFilter(key)}
                  className={`rounded px-2 py-0.5 font-medium transition-colors cursor-pointer ${
                    quickFilter === key
                      ? "bg-accent text-white"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* TV Country selector */}
            <label className="inline-flex items-center gap-1 rounded border border-line bg-surface px-2 py-0.5 text-[11px] text-ink-secondary">
              <Tv className="h-3 w-3 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
              <select
                id="dashboard-tv-country"
                value={tvCountry}
                onChange={(e) => handleTvCountryChange(e.target.value)}
                aria-label={t("calendar.tvCountry")}
                className="bg-transparent font-mono text-[11px] font-semibold text-ink focus:outline-none cursor-pointer"
              >
                {TV_COUNTRY_OPTIONS.map((code) => (
                  <option key={code} value={code} className="bg-surface text-ink">
                    {code === "ALL"
                      ? t("tv.allCountries")
                      : `${code}${COUNTRIES[code] ? ` · ${lang === "en" ? COUNTRIES[code].nameEn : COUNTRIES[code].nameDe}` : ""}`}
                  </option>
                ))}
              </select>
            </label>

            <Link
              href="/calendar"
              className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
            >
              {t("dashboard.viewCalendar")}
              <ArrowRight className="h-3 w-3" />
            </Link>
          </div>
        </div>

        {data.upcomingRaces.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={t("dashboard.noUpcoming")}
              showSyncCta={!hasAnyData}
              onResetFilters={
                quickFilter !== "all"
                  ? () => handleQuickFilter("all")
                  : undefined
              }
              compact
            />
          </div>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[125px]">{t("common.date")}</th>
                  <th>{t("common.race")}</th>
                  <th className="w-[62px]">{t("common.country")}</th>
                  <th className="w-[74px]">UCI</th>
                  <th className="w-[115px]">{t("calendar.discipline")}</th>
                  <th className="w-[95px]">{t("common.time")}</th>
                  <th>
                    TV ({tvCountry === "ALL" ? t("common.all") : tvCountry})
                  </th>
                  <th className="w-[36px] text-center" aria-label={t("nav.watchlist")}>
                    <Star className="mx-auto h-3 w-3" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.upcomingRaces.map((race) => {
                  const visibleBroadcasts =
                    tvCountry === "ALL"
                      ? race.broadcasts
                      : race.countryBroadcasts.length > 0
                        ? race.countryBroadcasts
                        : race.broadcasts;
                  const countdown = race.startTimeUtc
                    ? formatCountdown(race.startTimeUtc, lang, nowMs)
                    : null;
                  const startLocal = race.startTimeUtc
                    ? formatTime(race.startTimeUtc, timezone, lang)
                    : visibleBroadcasts[0]?.startTimeUtc
                      ? formatTime(
                          visibleBroadcasts[0].startTimeUtc,
                          timezone,
                          lang
                        )
                      : null;

                  return (
                    <tr key={race.id}>
                      <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                        <div className="flex flex-col gap-0.5">
                          <div className="flex items-center gap-1.5">
                            <span>
                              {race.startDate === race.endDate
                                ? formatDate(race.startDate, lang, {
                                    includeYear: false,
                                  })
                                : formatDateRange(
                                    race.startDate,
                                    race.endDate,
                                    lang
                                  ).replace(/ \d{4}$/, "")}
                            </span>
                            {race.status === "live" || race.isToday ? (
                              <RaceStatusBadge
                                status={race.status}
                                isToday={race.isToday}
                              />
                            ) : null}
                          </div>
                          {countdown && !countdown.isPast ? (
                            <span className="text-[10.5px] text-accent font-medium">
                              {countdown.label}
                            </span>
                          ) : null}
                        </div>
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
                          <div className="flex items-center gap-2 text-[11px] text-ink-muted">
                            {race.isStageRace ? (
                              <span>
                                {t("calendar.stagesCount", {
                                  count: race.stageCount,
                                })}
                              </span>
                            ) : null}
                            {race.location ? (
                              <span className="truncate max-w-[200px]">
                                {race.location}
                              </span>
                            ) : null}
                          </div>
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
                        <UciClassBadge uciClass={race.uciClass} />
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

                      <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                        {startLocal || "—"}
                      </td>

                      <td>
                        {visibleBroadcasts.length > 0 ? (
                          <div className="flex flex-wrap items-center gap-1">
                            {visibleBroadcasts.slice(0, 3).map((b) => (
                              <TvBroadcastBadge
                                key={b.id}
                                broadcast={b}
                                showCountry={
                                  tvCountry === "ALL" ||
                                  b.countryCode !== tvCountry
                                }
                                compact
                              />
                            ))}
                            {visibleBroadcasts.length > 3 ? (
                              <Link
                                href={`/races/${race.slug}`}
                                prefetch={false}
                                className="font-mono text-[10.5px] text-ink-muted hover:text-accent"
                              >
                                +{visibleBroadcasts.length - 3}
                              </Link>
                            ) : null}
                          </div>
                        ) : (
                          <span className="text-[11px] text-ink-muted">—</span>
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
      </section>

      {/* MAIN 2-COLUMN PCS GRID */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        {/* LEFT COLUMN: Latest Results + My Watchlist + TV Highlights */}
        <div className="min-w-0 space-y-4">
          {/* Latest Results */}
          <section
            aria-labelledby="dashboard-results-heading"
            className="overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
              <div className="flex items-center gap-2">
                <Trophy className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2
                  id="dashboard-results-heading"
                  className="text-xs font-bold uppercase tracking-wider text-ink"
                >
                  {t("dashboard.latestResults")}
                </h2>
              </div>
              <Link
                href="/results"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                {t("dashboard.viewAllResults")}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {data.latestResults.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("dashboard.noResults")}
                  showSyncCta={!hasAnyData}
                  compact
                />
              </div>
            ) : (
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[84px]">{t("common.date")}</th>
                      <th>{t("common.race")}</th>
                      <th className="w-[68px]">UCI</th>
                      <th>1.</th>
                      <th className="hidden sm:table-cell">2.</th>
                      <th className="hidden xl:table-cell">3.</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.latestResults.map((race) => {
                      const p1 = race.podium[0];
                      const p2 = race.podium[1];
                      const p3 = race.podium[2];

                      return (
                        <tr key={race.id}>
                          <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                            {formatDate(race.endDate, lang, {
                              includeYear: false,
                            })}
                          </td>
                          <td>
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
                          </td>
                          <td>
                            <UciClassBadge uciClass={race.uciClass} />
                          </td>
                          <td>
                            {p1 ? (
                              <div className="flex items-center gap-1.5">
                                <span
                                  className="inline-block h-2 w-2 shrink-0 rounded-full bg-amber-500"
                                  aria-hidden="true"
                                />
                                {p1.riderSlug ? (
                                  <Link
                                    href={`/riders/${p1.riderSlug}`}
                                    prefetch={false}
                                    className="font-semibold text-ink hover:text-accent hover:underline"
                                  >
                                    {p1.riderName}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-ink">
                                    {p1.riderName}
                                  </span>
                                )}
                                {p1.riderNationality ? (
                                  <CountryBadge
                                    code={p1.riderNationality}
                                    showFlag={false}
                                    compact
                                  />
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="hidden sm:table-cell">
                            {p2 ? (
                              <div className="flex items-center gap-1.5 text-ink-secondary">
                                {p2.riderSlug ? (
                                  <Link
                                    href={`/riders/${p2.riderSlug}`}
                                    prefetch={false}
                                    className="hover:text-accent hover:underline"
                                  >
                                    {p2.riderName}
                                  </Link>
                                ) : (
                                  <span>{p2.riderName}</span>
                                )}
                                {p2.gapSeconds !== null &&
                                p2.gapSeconds !== undefined ? (
                                  <span className="font-mono text-[11px] text-ink-muted tnum">
                                    {formatGapSeconds(p2.gapSeconds)}
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                          <td className="hidden xl:table-cell">
                            {p3 ? (
                              <div className="flex items-center gap-1.5 text-ink-secondary">
                                {p3.riderSlug ? (
                                  <Link
                                    href={`/riders/${p3.riderSlug}`}
                                    prefetch={false}
                                    className="hover:text-accent hover:underline"
                                  >
                                    {p3.riderName}
                                  </Link>
                                ) : (
                                  <span>{p3.riderName}</span>
                                )}
                              </div>
                            ) : (
                              <span className="text-ink-muted">—</span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* TV Highlights for Selected Country */}
          {data.tvHighlights.length > 0 ? (
            <section
              aria-labelledby="dashboard-tv-heading"
              className="overflow-hidden rounded-md border border-line bg-surface"
            >
              <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
                <div className="flex items-center gap-2">
                  <Tv
                    className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                    aria-hidden="true"
                  />
                  <h2
                    id="dashboard-tv-heading"
                    className="text-xs font-bold uppercase tracking-wider text-ink"
                  >
                    {t("dashboard.tvForCountry", {
                      country:
                        tvCountry === "ALL"
                          ? t("tv.allCountries")
                          : tvCountry,
                    })}
                  </h2>
                </div>
                <Link
                  href="/tv"
                  className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  {t("dashboard.viewTvGuide")}
                  <ArrowRight className="h-3 w-3" />
                </Link>
              </div>
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[82px]">{t("common.date")}</th>
                      <th className="w-[105px]">{t("tv.broadcastTime")}</th>
                      <th>{t("common.race")}</th>
                      <th>{t("tv.broadcaster")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.tvHighlights.slice(0, 8).map((item) => (
                      <tr key={item.id}>
                        <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                          {formatDate(item.date, lang, { includeYear: false })}
                        </td>
                        <td className="font-mono text-[12px] text-ink whitespace-nowrap tnum">
                          {item.startTimeUtc
                            ? formatTime(item.startTimeUtc, timezone, lang)
                            : "—"}
                          {item.endTimeUtc
                            ? `–${formatTime(item.endTimeUtc, timezone, lang)}`
                            : ""}
                        </td>
                        <td>
                          {item.raceSlug ? (
                            <Link
                              href={`/races/${item.raceSlug}`}
                              prefetch={false}
                              className="font-medium text-ink hover:text-accent hover:underline"
                            >
                              {item.raceName}
                            </Link>
                          ) : (
                            <span className="font-medium text-ink">
                              {item.raceName}
                            </span>
                          )}
                          {item.stageName ? (
                            <span className="ml-1.5 text-[11px] text-ink-muted">
                              · {item.stageName}
                            </span>
                          ) : null}
                        </td>
                        <td>
                          <TvBroadcastBadge
                            broadcast={item}
                            showTime={false}
                            showCountry={tvCountry === "ALL"}
                          />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* My Watchlist */}
          <section
            aria-labelledby="dashboard-watchlist-heading"
            className="overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
              <div className="flex items-center gap-2">
                <Star className="h-4 w-4 text-accent" aria-hidden="true" />
                <h2
                  id="dashboard-watchlist-heading"
                  className="text-xs font-bold uppercase tracking-wider text-ink"
                >
                  {t("dashboard.pinnedWatchlist")}
                </h2>
              </div>
              <Link
                href="/watchlist"
                className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
              >
                {t("dashboard.manageWatchlist")}
                <ArrowRight className="h-3 w-3" />
              </Link>
            </div>

            {data.watchlist.length === 0 ? (
              <div className="px-4 py-5 text-xs text-ink-secondary">
                {t("dashboard.noWatchlist")}
              </div>
            ) : (
              <div className="divide-y divide-line">
                {data.watchlist.slice(0, 8).map((item) => {
                  const href =
                    item.entityType === "race"
                      ? `/races/${item.entitySlug}`
                      : item.entityType === "rider"
                        ? `/riders/${item.entitySlug}`
                        : `/teams/${item.entitySlug}`;
                  const nextRace = item.upcomingRaces[0];
                  const latestRes = item.recentResults[0];

                  return (
                    <div
                      key={`${item.entityType}-${item.entitySlug}`}
                      className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs hover:bg-surface-hover"
                    >
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-[10px] uppercase text-ink-muted">
                          {item.entityType === "race"
                            ? t("common.race")
                            : item.entityType === "rider"
                              ? t("common.rider")
                              : t("common.team")}
                        </span>
                        <Link
                          href={href}
                          prefetch={false}
                          className="truncate font-semibold text-ink hover:text-accent hover:underline"
                        >
                          {item.entityName}
                        </Link>
                      </div>

                      <div className="flex items-center gap-2 text-[11px] text-ink-secondary">
                        {item.race ? (
                          <span className="font-mono tnum">
                            {formatDate(item.race.startDate, lang, {
                              includeYear: false,
                            })}
                          </span>
                        ) : nextRace ? (
                          <span>
                            → {nextRace.name} (
                            <span className="font-mono tnum">
                              {formatDate(nextRace.startDate, lang, {
                                includeYear: false,
                              })}
                            </span>
                            )
                          </span>
                        ) : latestRes ? (
                          <span>
                            #{latestRes.rankLabel ?? latestRes.rank} ·{" "}
                            {latestRes.raceName}
                          </span>
                        ) : null}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>
        </div>

        {/* RIGHT SIDEBAR: UCI Rankings (Top 10 Riders + Top 5 Teams) & Sync Status */}
        <aside className="space-y-4">
          {/* UCI Rankings Compact Widget */}
          <section
            aria-labelledby="dashboard-rankings-heading"
            className="overflow-hidden rounded-md border border-line bg-surface"
          >
            <div className="flex items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
              <h2
                id="dashboard-rankings-heading"
                className="text-xs font-bold uppercase tracking-wider text-ink"
              >
                {t("nav.rankings")}
              </h2>
              <Link
                href="/rankings"
                className="text-xs font-medium text-accent hover:underline"
              >
                {t("dashboard.viewRankings")} →
              </Link>
            </div>

            {/* 4-tab switcher */}
            <div className="grid grid-cols-4 border-b border-line bg-surface-subtle/40 text-[11px] font-semibold">
              {(
                [
                  ["roadMen", lang === "en" ? "Road M" : "Straße M"],
                  ["roadWomen", lang === "en" ? "Road W" : "Straße W"],
                  ["cxMen", "CX M"],
                  ["cxWomen", "CX W"],
                ] as const
              ).map(([tabKey, label]) => (
                <button
                  key={tabKey}
                  type="button"
                  id={`dashboard-ranking-tab-${tabKey}`}
                  onClick={() => setRankingTab(tabKey)}
                  className={`py-1.5 text-center transition-colors cursor-pointer ${
                    rankingTab === tabKey
                      ? "border-b-2 border-accent bg-surface text-ink"
                      : "text-ink-secondary hover:text-ink"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Top 10 Riders */}
            <div className="p-2">
              <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                Top 10 {t("common.riders")}
              </div>
              {fallbackRiders.length === 0 ? (
                <p className="px-1 py-3 text-xs text-ink-muted">
                  {t("rankings.noRankings")}
                </p>
              ) : (
                <table className="w-full text-xs">
                  <tbody className="divide-y divide-line">
                    {fallbackRiders.slice(0, 10).map((row) => (
                      <tr key={row.id} className="hover:bg-surface-hover">
                        <td className="w-6 py-1 pl-1 font-mono text-[11px] font-semibold text-ink-muted tnum">
                          {row.rank}
                        </td>
                        <td className="py-1 pr-1.5">
                          <div className="flex items-center gap-1 min-w-0">
                            <CountryBadge
                              code={row.nationality}
                              showFlag={false}
                              compact
                            />
                            {row.entitySlug ? (
                              <Link
                                href={`/riders/${row.entitySlug}`}
                                prefetch={false}
                                className="truncate font-medium text-ink hover:text-accent hover:underline"
                              >
                                {row.entityName}
                              </Link>
                            ) : (
                              <span className="truncate font-medium text-ink">
                                {row.entityName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="py-1 pr-1 text-right font-mono text-[11px] font-semibold text-ink tnum whitespace-nowrap">
                          {formatPoints(row.points, lang)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}

              {/* Top 5 Teams */}
              {activeRanking.teams.length > 0 ? (
                <div className="mt-3 border-t border-line pt-2">
                  <div className="mb-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-ink-muted">
                    Top 5 {t("common.teams")}
                  </div>
                  <table className="w-full text-xs">
                    <tbody className="divide-y divide-line">
                      {activeRanking.teams.slice(0, 5).map((row) => (
                        <tr key={row.id} className="hover:bg-surface-hover">
                          <td className="w-6 py-1 pl-1 font-mono text-[11px] font-semibold text-ink-muted tnum">
                            {row.rank}
                          </td>
                          <td className="py-1 pr-1.5">
                            {row.entitySlug ? (
                              <Link
                                href={`/teams/${row.entitySlug}`}
                                prefetch={false}
                                className="block truncate font-medium text-ink hover:text-accent hover:underline"
                              >
                                {row.entityName}
                              </Link>
                            ) : (
                              <span className="block truncate font-medium text-ink">
                                {row.entityName}
                              </span>
                            )}
                          </td>
                          <td className="py-1 pr-1 text-right font-mono text-[11px] font-semibold text-ink tnum whitespace-nowrap">
                            {formatPoints(row.points, lang)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
          </section>

          {/* Data Status & Quick Links Card */}
          <section
            aria-labelledby="dashboard-status-heading"
            className="rounded-md border border-line bg-surface p-3 text-xs"
          >
            <div className="mb-2 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                <Database className="h-3.5 w-3.5 text-accent" aria-hidden="true" />
                <h2
                  id="dashboard-status-heading"
                  className="text-xs font-bold uppercase tracking-wider text-ink"
                >
                  {t("sync.databaseOverview")}
                </h2>
              </div>
              <span
                className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-mono text-[10px] font-semibold ${
                  data.lastSync.lastStatus === "success"
                    ? "bg-emerald-600/12 text-emerald-700 dark:text-emerald-300"
                    : data.lastSync.lastStatus === "error"
                      ? "bg-red-600/12 text-red-700 dark:text-red-300"
                      : "bg-surface-subtle text-ink-muted"
                }`}
              >
                {data.lastSync.lastSyncAt
                  ? formatRelativeTime(data.lastSync.lastSyncAt, lang, nowMs)
                  : t("dashboard.neverSynced")}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1.5 text-center">
              {[
                [t("dashboard.racesInDb"), data.lastSync.counts.races],
                [t("dashboard.broadcastsInDb"), data.lastSync.counts.tvBroadcasts],
                [t("dashboard.ridersInDb"), data.lastSync.counts.riders],
                [t("dashboard.resultsInDb"), data.lastSync.counts.raceResults],
              ].map(([label, val]) => (
                <div
                  key={String(label)}
                  className="rounded border border-line bg-surface-subtle px-2 py-1.5"
                >
                  <div className="font-mono text-sm font-bold text-ink tnum">
                    {formatNumber(Number(val), lang)}
                  </div>
                  <div className="text-[10.5px] text-ink-muted">{label}</div>
                </div>
              ))}
            </div>

            <div className="mt-3 flex items-center gap-2">
              <Link
                href="/sync"
                className="flex flex-1 items-center justify-center gap-1.5 rounded bg-accent px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright transition-colors"
              >
                <RefreshCw className="h-3.5 w-3.5" />
                {t("dashboard.syncNow")}
              </Link>
              <Link
                href="/live"
                className="flex items-center justify-center gap-1 rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover"
              >
                <Radio className="h-3.5 w-3.5 text-red-600 dark:text-red-400" />
                {t("common.live")}
              </Link>
            </div>
          </section>
        </aside>
      </div>
    </div>
  );
}
