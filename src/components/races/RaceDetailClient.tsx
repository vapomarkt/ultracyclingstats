"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  ExternalLink,
  FileText,
  Globe,
  History,
  Pencil,
  Plus,
  Radio,
  RefreshCw,
  Search,
  Star,
  Trophy,
  Tv,
  Users,
} from "lucide-react";
import {
  formatDate,
  formatDateRange,
  formatDistance,
  formatElevation,
  formatGapSeconds,
  formatPoints,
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
import { JerseyBadge } from "@/components/ui/JerseyBadge";
import { RouteProfileSvg } from "@/components/ui/RouteProfileSvg";
import { AccessTypePill, TvBroadcastBadge } from "@/components/ui/TvBroadcastBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import { TvBroadcastModal } from "@/components/tv/TvBroadcastModal";
import type {
  ClassificationType,
  RaceDetailDto,
  RaceResultDto,
  TvBroadcastDto,
} from "@/lib/types";

type RaceTabKey = "overview" | "results" | "startlist" | "history" | "tv";

interface RaceDetailClientProps {
  initialDetail: RaceDetailDto;
}

export function RaceDetailClient({ initialDetail }: RaceDetailClientProps) {
  const router = useRouter();
  const { lang, timezone, defaultTvCountry, t } = useApp();

  const [detail, setDetail] = useState<RaceDetailDto>(initialDetail);
  const [activeTab, setActiveTab] = useState<RaceTabKey>(() => {
    if (
      initialDetail.race.status === "finished" &&
      initialDetail.availableClassifications.length > 0
    ) {
      return "results";
    }
    return "overview";
  });

  const [activeClassification, setActiveClassification] =
    useState<ClassificationType>(() => {
      if (initialDetail.availableClassifications.includes("gc")) return "gc";
      if (initialDetail.availableClassifications.includes("result"))
        return "result";
      return initialDetail.availableClassifications[0] ?? "result";
    });
  const [selectedStageId, setSelectedStageId] = useState<number | "all">(
    initialDetail.stages[0]?.id ?? "all"
  );

  const [startlistQuery, setStartlistQuery] = useState("");
  const [startlistMode, setStartlistMode] = useState<"teams" | "table">("teams");
  const [tvCountryFilter, setTvCountryFilter] = useState<string>("all");

  const [hydrating, setHydrating] = useState(false);
  const [hydrateMessage, setHydrateMessage] = useState<string | null>(null);

  const [tvModalOpen, setTvModalOpen] = useState(false);
  const [editingBroadcast, setEditingBroadcast] =
    useState<TvBroadcastDto | null>(null);

  const { race, stages, startlist, favorites, history, tvBroadcasts } = detail;

  const refreshDetailFromApi = async () => {
    try {
      const res = await fetch(`/api/races/${encodeURIComponent(race.slug)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const updated = (await res.json()) as RaceDetailDto;
        setDetail(updated);
      }
    } catch {
      // Fallback to router refresh
    }
    router.refresh();
  };

  const handleHydrate = async () => {
    if (hydrating) return;
    setHydrating(true);
    setHydrateMessage(null);
    try {
      const res = await fetch(
        `/api/races/${encodeURIComponent(race.slug)}/hydrate`,
        { method: "POST" }
      );
      if (res.ok) {
        await refreshDetailFromApi();
        setHydrateMessage(
          lang === "en"
            ? "Race details refreshed."
            : "Renndetails wurden aktualisiert."
        );
      } else {
        await refreshDetailFromApi();
        setHydrateMessage(
          lang === "en"
            ? "Loaded latest cached race data."
            : "Aktuelle gespeicherte Renndaten geladen."
        );
      }
    } catch {
      setHydrateMessage(t("errors.networkError"));
    } finally {
      setHydrating(false);
    }
  };

  // Active results list based on classification + optional stage selection
  const visibleResults: RaceResultDto[] = useMemo(() => {
    if (activeClassification === "stage") {
      if (selectedStageId !== "all") {
        return detail.stageResultsByStageId[selectedStageId] ?? [];
      }
      return detail.resultsByClassification.stage ?? [];
    }
    return detail.resultsByClassification[activeClassification] ?? [];
  }, [activeClassification, selectedStageId, detail]);

  // Filtered startlist
  const filteredStartlist = useMemo(() => {
    const q = startlistQuery.trim().toLowerCase();
    if (!q) return startlist;
    return startlist.filter(
      (s) =>
        s.riderName.toLowerCase().includes(q) ||
        (s.teamName ?? "").toLowerCase().includes(q) ||
        (s.riderNationality ?? "").toLowerCase().includes(q) ||
        (s.bibNumber ?? "").toLowerCase().includes(q)
    );
  }, [startlist, startlistQuery]);

  const startlistByTeam = useMemo(() => {
    const map = new Map<string, typeof filteredStartlist>();
    for (const entry of filteredStartlist) {
      const key = entry.teamName || t("common.unknown");
      const list = map.get(key) ?? [];
      list.push(entry);
      map.set(key, list);
    }
    return Array.from(map.entries()).sort(([a], [b]) => a.localeCompare(b));
  }, [filteredStartlist, t]);

  // TV country list for race broadcasts
  const tvCountries = useMemo(() => {
    const set = new Set<string>();
    for (const b of tvBroadcasts) {
      set.add(b.countryCode);
    }
    return Array.from(set).sort();
  }, [tvBroadcasts]);

  const filteredBroadcasts = useMemo(() => {
    if (tvCountryFilter === "all") return tvBroadcasts;
    return tvBroadcasts.filter((b) => b.countryCode === tvCountryFilter);
  }, [tvBroadcasts, tvCountryFilter]);

  const userCountryBroadcasts = useMemo(
    () =>
      tvBroadcasts.filter(
        (b) =>
          b.countryCode.toUpperCase() === defaultTvCountry.toUpperCase() ||
          b.countryCode.toUpperCase() === "INT"
      ),
    [tvBroadcasts, defaultTvCountry]
  );

  // Representative profile points:
  // For multi-stage races, build a stage-by-stage cumulative terrain profile across all stages;
  // for single-day races, use stage profilePoints if available.
  const heroProfilePoints = useMemo(() => {
    if (stages.length > 1) {
      const inferElev = (profileType: string | null): number => {
        const s = (profileType || "").toLowerCase();
        if (s.includes("mountain") || s.includes("berg")) return 3600;
        if (s.includes("hill") || s.includes("punch")) return 2100;
        if (s.includes("cobble") || s.includes("gravel")) return 1300;
        if (s === "itt" || s === "ttt") return 450;
        if (s.includes("flat") || s.includes("sprint")) return 650;
        return 1100;
      };

      const ordered = [...stages].sort((a, b) => a.stageOrder - b.stageOrder);
      let cumulativeKm = 0;
      let maxElev = -1;
      let peakIdx = -1;

      const pts = ordered.map((st, idx) => {
        const elev =
          st.elevationM !== null && st.elevationM > 0
            ? st.elevationM
            : inferElev(st.profileType);
        if (elev > maxElev) {
          maxElev = elev;
          peakIdx = idx;
        }
        const kmPos =
          idx === 0
            ? 0
            : cumulativeKm + (st.distanceKm && st.distanceKm > 0 ? st.distanceKm : 150);
        cumulativeKm = kmPos;
        return {
          km: Math.round(kmPos),
          elevationM: Math.round(elev),
          stageNumber: st.stageNumber,
        };
      });

      return pts.map((pt, idx) => {
        let label: string | undefined;
        if (idx === 0) {
          label = lang === "en" ? `St. ${pt.stageNumber}` : `Et. ${pt.stageNumber}`;
        } else if (idx === pts.length - 1) {
          label = lang === "en" ? `St. ${pt.stageNumber}` : `Et. ${pt.stageNumber}`;
        } else if (idx === peakIdx && pts.length >= 4) {
          label = lang === "en" ? `St. ${pt.stageNumber}` : `Et. ${pt.stageNumber}`;
        }
        return {
          km: pt.km,
          elevationM: pt.elevationM,
          ...(label ? { label } : {}),
        };
      });
    }

    const stageWithPts = stages.find((s) => s.profilePoints.length >= 2);
    return stageWithPts?.profilePoints ?? [];
  }, [stages, lang]);

  const heroProfileLabelOverride =
    stages.length > 1 && !race.profileType
      ? `${t("calendar.stageRace")} (${t("calendar.stagesCount", { count: stages.length })})`
      : undefined;

  return (
    <div className="space-y-4">
      {/* Breadcrumb */}
      <div className="flex items-center gap-2 text-xs text-ink-secondary">
        <Link
          href="/calendar"
          className="inline-flex items-center gap-1 hover:text-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("nav.calendar")}
        </Link>
        <span className="text-ink-muted">/</span>
        <span className="font-mono text-ink-muted">{race.season}</span>
      </div>

      {/* Compact Rich Race Header */}
      <section className="rounded-md border border-line bg-surface p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="min-w-0 space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <UciClassBadge uciClass={race.uciClass} />
              <DisciplineBadge discipline={race.discipline} />
              <GenderAgeBadge
                gender={race.gender}
                ageCategory={race.ageCategory}
              />
              <RaceStatusBadge status={race.status} />
              <CountryBadge
                code={race.countryCode}
                nameFallback={race.countryName}
                showName
              />
            </div>

            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {race.name}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
              <span className="inline-flex items-center gap-1 font-mono tnum">
                <Calendar className="h-3.5 w-3.5 text-ink-muted" />
                {formatDateRange(race.startDate, race.endDate, lang)}
              </span>
              {race.location ? <span>{race.location}</span> : null}
              {race.isStageRace ? (
                <span className="font-mono tnum">
                  {t("calendar.stagesCount", { count: race.stageCount })}
                </span>
              ) : null}
              {race.distanceKm ? (
                <span className="font-mono tnum">
                  {formatDistance(race.distanceKm, lang)}
                </span>
              ) : null}
              {race.elevationM ? (
                <span className="font-mono tnum">
                  ↗ {formatElevation(race.elevationM, lang)}
                </span>
              ) : null}
            </div>

            {/* External Official Links */}
            {(race.officialWebsite ||
              race.liveTimingUrl ||
              race.liveBlogUrl ||
              race.startlistPdfUrl) ? (
              <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                {race.officialWebsite ? (
                  <a
                    href={race.officialWebsite}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:border-line-strong hover:text-accent"
                  >
                    <Globe className="h-3 w-3" />
                    {t("raceDetail.officialWebsite")}
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                  </a>
                ) : null}
                {race.liveTimingUrl ? (
                  <a
                    href={race.liveTimingUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-red-600/30 bg-red-600/10 px-2 py-1 font-semibold text-red-700 hover:bg-red-600/15 dark:text-red-300"
                  >
                    <Radio className="h-3 w-3" />
                    {t("raceDetail.liveTiming")}
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                  </a>
                ) : null}
                {race.liveBlogUrl ? (
                  <a
                    href={race.liveBlogUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:border-line-strong hover:text-accent"
                  >
                    {t("raceDetail.liveBlog")}
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                  </a>
                ) : null}
                {race.startlistPdfUrl ? (
                  <a
                    href={race.startlistPdfUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2 py-1 font-medium text-ink hover:border-line-strong hover:text-accent"
                  >
                    <FileText className="h-3 w-3" />
                    {t("raceDetail.startlistPdf")}
                    <ExternalLink className="h-2.5 w-2.5 opacity-60" />
                  </a>
                ) : null}
              </div>
            ) : null}
          </div>

          {/* Right Header Actions */}
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            <WatchlistButton
              id="race-detail-watchlist-btn"
              entityType="race"
              entitySlug={race.slug}
              entityName={race.name}
              meta={{ startDate: race.startDate, uciClass: race.uciClass }}
              variant="button"
            />
            <button
              type="button"
              id="race-hydrate-btn"
              onClick={() => void handleHydrate()}
              disabled={hydrating}
              className="inline-flex items-center gap-1.5 rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${hydrating ? "animate-spin" : ""}`}
              />
              <span>
                {hydrating
                  ? t("raceDetail.hydrating")
                  : t("raceDetail.hydrateDetails")}
              </span>
            </button>
          </div>
        </div>

        {hydrateMessage ? (
          <div className="mt-3 rounded border border-amber-500/35 bg-accent-soft px-3 py-1.5 text-xs text-accent-ink dark:text-amber-300">
            {hydrateMessage}
          </div>
        ) : null}

        {/* Quick Winner & User-Country TV Strip */}
        {(race.winnerName || userCountryBroadcasts.length > 0) ? (
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3 text-xs">
            {race.winnerName ? (
              <div className="flex items-center gap-2">
                <Trophy className="h-3.5 w-3.5 text-amber-500" />
                <span className="text-ink-secondary">
                  {t("calendar.winner")}:
                </span>
                {race.winnerSlug ? (
                  <Link
                    href={`/riders/${race.winnerSlug}`}
                    className="font-bold text-ink hover:text-accent hover:underline"
                  >
                    {race.winnerName}
                  </Link>
                ) : (
                  <span className="font-bold text-ink">{race.winnerName}</span>
                )}
                {race.winnerNationality ? (
                  <CountryBadge code={race.winnerNationality} compact />
                ) : null}
                {race.winnerTeam ? (
                  <span className="text-ink-muted">({race.winnerTeam})</span>
                ) : null}
              </div>
            ) : (
              <span />
            )}

            {userCountryBroadcasts.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                <span className="text-[11px] font-semibold uppercase text-ink-muted">
                  TV ({defaultTvCountry}):
                </span>
                {userCountryBroadcasts.slice(0, 3).map((b) => (
                  <TvBroadcastBadge key={b.id} broadcast={b} />
                ))}
              </div>
            ) : null}
          </div>
        ) : null}
      </section>

      {/* Interactive Tab Bar */}
      <div
        role="tablist"
        aria-label="Race sections"
        className="flex items-center gap-1 overflow-x-auto border-b border-line"
      >
        {(
          [
            {
              key: "overview",
              label: race.isStageRace
                ? `${t("raceDetail.overview")} & ${t("raceDetail.stages")} (${stages.length})`
                : t("raceDetail.overview"),
              icon: Calendar,
            },
            {
              key: "results",
              label: `${t("raceDetail.results")} (${detail.results.length})`,
              icon: Trophy,
            },
            {
              key: "startlist",
              label: `${t("raceDetail.startlist")} & ${t("raceDetail.favorites")} (${startlist.length})`,
              icon: Users,
            },
            {
              key: "history",
              label: `${t("raceDetail.history")} (${history.length})`,
              icon: History,
            },
            {
              key: "tv",
              label: `${t("raceDetail.tv")} (${tvBroadcasts.length})`,
              icon: Tv,
            },
          ] as const
        ).map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.key;
          return (
            <button
              key={tab.key}
              type="button"
              role="tab"
              id={`race-tab-${tab.key}`}
              aria-selected={active}
              onClick={() => setActiveTab(tab.key)}
              className={`relative inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                active
                  ? "text-ink after:absolute after:bottom-0 after:left-0 after:right-0 after:h-[2px] after:bg-accent"
                  : "text-ink-secondary hover:text-ink"
              }`}
            >
              <Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* TAB 1: OVERVIEW & STAGES */}
      {activeTab === "overview" ? (
        <div className="space-y-4">
          <RouteProfileSvg
            profileType={race.profileType}
            profilePoints={heroProfilePoints}
            distanceKm={race.distanceKm}
            elevationM={race.elevationM}
            labelOverride={heroProfileLabelOverride}
            variant="chart"
          />

          {stages.length > 0 ? (
            <section className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  {t("raceDetail.stages")} ({stages.length})
                </h2>
              </div>
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[56px]">#</th>
                      <th className="w-[95px]">{t("common.date")}</th>
                      <th>{t("common.stage")}</th>
                      <th className="w-[82px] text-right">
                        {t("raceDetail.distance")}
                      </th>
                      <th className="w-[84px] text-right">
                        {t("raceDetail.elevation")}
                      </th>
                      <th className="w-[125px]">{t("raceDetail.profile")}</th>
                      <th>{t("raceDetail.stageWinner")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {stages.map((st) => {
                      const hasStageResults =
                        (detail.stageResultsByStageId[st.id]?.length ?? 0) > 0;
                      return (
                        <tr key={st.id}>
                          <td className="font-mono text-xs font-bold text-ink tnum">
                            {st.stageNumber}
                          </td>
                          <td className="font-mono text-[12px] text-ink-secondary whitespace-nowrap tnum">
                            {st.date
                              ? formatDate(st.date, lang, { includeYear: false })
                              : "—"}
                          </td>
                          <td>
                            <div className="font-medium text-ink">
                              {st.startLocation && st.finishLocation
                                ? `${st.startLocation} → ${st.finishLocation}`
                                : st.name}
                            </div>
                            {hasStageResults ? (
                              <button
                                type="button"
                                onClick={() => {
                                  setActiveClassification("stage");
                                  setSelectedStageId(st.id);
                                  setActiveTab("results");
                                }}
                                className="text-[11px] font-medium text-accent hover:underline cursor-pointer"
                              >
                                {t("raceDetail.classifications.stage")} →
                              </button>
                            ) : null}
                          </td>
                          <td className="text-right font-mono text-xs text-ink-secondary tnum whitespace-nowrap">
                            {formatDistance(st.distanceKm, lang)}
                          </td>
                          <td className="text-right font-mono text-xs text-ink-secondary tnum whitespace-nowrap">
                            {formatElevation(st.elevationM, lang)}
                          </td>
                          <td>
                            <RouteProfileSvg
                              profileType={st.profileType}
                              variant="icon"
                            />
                          </td>
                          <td>
                            {st.winnerName ? (
                              <div className="flex items-center gap-1.5 text-xs">
                                {st.winnerSlug ? (
                                  <Link
                                    href={`/riders/${st.winnerSlug}`}
                                    prefetch={false}
                                    className="font-semibold text-ink hover:text-accent hover:underline"
                                  >
                                    {st.winnerName}
                                  </Link>
                                ) : (
                                  <span className="font-semibold text-ink">
                                    {st.winnerName}
                                  </span>
                                )}
                                {st.winnerTeam ? (
                                  <span className="text-[11px] text-ink-muted">
                                    ({st.winnerTeam})
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <RaceStatusBadge status={st.status} />
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <div className="rounded-md border border-line bg-surface p-3 text-xs">
                <h2 className="mb-2 text-xs font-bold uppercase tracking-wider text-ink">
                  {t("raceDetail.overview")}
                </h2>
                <dl className="divide-y divide-line">
                  <div className="flex justify-between py-1.5">
                    <dt className="text-ink-secondary">{t("raceDetail.dates")}</dt>
                    <dd className="font-mono font-medium text-ink tnum">
                      {formatDateRange(race.startDate, race.endDate, lang)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <dt className="text-ink-secondary">
                      {t("raceDetail.category")}
                    </dt>
                    <dd>
                      <UciClassBadge uciClass={race.uciClass} />
                    </dd>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <dt className="text-ink-secondary">
                      {t("raceDetail.distance")}
                    </dt>
                    <dd className="font-mono font-medium text-ink tnum">
                      {formatDistance(race.distanceKm, lang)}
                    </dd>
                  </div>
                  <div className="flex justify-between py-1.5">
                    <dt className="text-ink-secondary">
                      {t("raceDetail.elevation")}
                    </dt>
                    <dd className="font-mono font-medium text-ink tnum">
                      {formatElevation(race.elevationM, lang)}
                    </dd>
                  </div>
                  {race.location ? (
                    <div className="flex justify-between py-1.5">
                      <dt className="text-ink-secondary">
                        {t("raceDetail.location")}
                      </dt>
                      <dd className="font-medium text-ink">{race.location}</dd>
                    </div>
                  ) : null}
                </dl>
              </div>

              <div className="rounded-md border border-line bg-surface p-3 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                    {t("raceDetail.tv")}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setActiveTab("tv")}
                    className="text-xs font-medium text-accent hover:underline cursor-pointer"
                  >
                    {t("common.viewAll")} →
                  </button>
                </div>
                {tvBroadcasts.length === 0 ? (
                  <p className="py-3 text-ink-muted">{t("raceDetail.noTvYet")}</p>
                ) : (
                  <div className="flex flex-wrap gap-1.5">
                    {tvBroadcasts.slice(0, 8).map((b) => (
                      <TvBroadcastBadge key={b.id} broadcast={b} />
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      ) : null}

      {/* TAB 2: RESULTS & CLASSIFICATIONS */}
      {activeTab === "results" ? (
        <section className="space-y-3">
          {detail.availableClassifications.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {detail.availableClassifications.map((cls) => (
                  <button
                    key={cls}
                    type="button"
                    id={`race-class-${cls}`}
                    onClick={() => setActiveClassification(cls)}
                    className={`inline-flex items-center gap-1.5 rounded border px-2.5 py-1 text-xs font-semibold transition-colors cursor-pointer ${
                      activeClassification === cls
                        ? "border-accent bg-accent-soft text-accent-ink dark:text-amber-300"
                        : "border-line bg-surface text-ink-secondary hover:text-ink"
                    }`}
                  >
                    <JerseyBadge classification={cls} size={15} />
                    <span>{t(`raceDetail.classifications.${cls}`)}</span>
                    <span className="font-mono text-[10.5px] opacity-75 tnum">
                      ({detail.resultsByClassification[cls].length})
                    </span>
                  </button>
                ))}
              </div>

              {activeClassification === "stage" && stages.length > 0 ? (
                <select
                  aria-label={t("raceDetail.selectStage")}
                  value={String(selectedStageId)}
                  onChange={(e) =>
                    setSelectedStageId(
                      e.target.value === "all" ? "all" : Number(e.target.value)
                    )
                  }
                  className="rounded border border-line bg-surface px-2.5 py-1 text-xs text-ink"
                >
                  <option value="all">{t("raceDetail.allStages")}</option>
                  {stages.map((st) => (
                    <option key={st.id} value={String(st.id)}>
                      {t("common.stage")} {st.stageNumber}: {st.name}
                    </option>
                  ))}
                </select>
              ) : null}
            </div>
          ) : null}

          {visibleResults.length === 0 ? (
            <EmptyState
              title={t("raceDetail.noResultsYet")}
              showSyncCta={false}
              compact
            />
          ) : (
            <div className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[54px]">{t("common.rank")}</th>
                      <th>
                        {activeClassification === "team"
                          ? t("common.team")
                          : t("common.rider")}
                      </th>
                      <th className="w-[62px]">{t("common.nation")}</th>
                      {activeClassification !== "team" ? (
                        <th>{t("common.team")}</th>
                      ) : null}
                      <th className="w-[120px] text-right">
                        {t("raceDetail.time")} / {t("raceDetail.gap")}
                      </th>
                      <th className="w-[78px] text-right">
                        {t("raceDetail.uciPoints")}
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleResults.map((row) => {
                      const isTeamRow =
                        activeClassification === "team" ||
                        row.classification === "team";
                      const teamTargetSlug = row.teamSlug || row.riderSlug;

                      return (
                        <tr key={row.id}>
                          <td className="font-mono text-xs font-bold text-ink tnum">
                            <span className="inline-flex items-center gap-1">
                              {row.rank === 1 ? (
                                <JerseyBadge
                                  classification={activeClassification}
                                  size={14}
                                />
                              ) : null}
                              <span>{row.rankLabel ?? row.rank ?? "—"}</span>
                            </span>
                          </td>
                          <td>
                            {isTeamRow ? (
                              teamTargetSlug ? (
                                <Link
                                  href={`/teams/${teamTargetSlug}`}
                                  prefetch={false}
                                  className="font-semibold text-ink hover:text-accent hover:underline"
                                >
                                  {row.teamName || row.riderName}
                                </Link>
                              ) : (
                                <span className="font-semibold text-ink">
                                  {row.teamName || row.riderName}
                                </span>
                              )
                            ) : row.riderSlug ? (
                              <Link
                                href={`/riders/${row.riderSlug}`}
                                prefetch={false}
                                className="font-semibold text-ink hover:text-accent hover:underline"
                              >
                                {row.riderName}
                              </Link>
                            ) : (
                              <span className="font-semibold text-ink">
                                {row.riderName}
                              </span>
                            )}
                          </td>
                          <td>
                            <CountryBadge
                              code={row.riderNationality}
                              compact
                            />
                          </td>
                          {activeClassification !== "team" ? (
                            <td className="text-ink-secondary">
                              {row.teamSlug && row.teamName ? (
                                <Link
                                  href={`/teams/${row.teamSlug}`}
                                  prefetch={false}
                                  className="hover:text-accent hover:underline"
                                >
                                  {row.teamName}
                                </Link>
                              ) : (
                                <span>{row.teamName || "—"}</span>
                              )}
                            </td>
                          ) : null}
                          <td className="text-right font-mono text-xs text-ink whitespace-nowrap tnum">
                            {row.timeText
                              ? row.timeText
                              : row.gapSeconds !== null &&
                                  row.gapSeconds !== undefined
                                ? formatGapSeconds(row.gapSeconds)
                                : row.points !== null
                                  ? `${formatPoints(row.points, lang)} ${t("common.ptsShort")}`
                                  : "—"}
                          </td>
                          <td className="text-right font-mono text-xs text-ink-secondary tnum">
                            {row.uciPoints !== null
                              ? formatPoints(row.uciPoints, lang)
                              : "—"}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 3: STARTLIST & FAVORITES */}
      {activeTab === "startlist" ? (
        <div className="space-y-4">
          {/* Favorites Spotlight */}
          {favorites.length > 0 ? (
            <section className="rounded-md border border-line bg-surface p-3">
              <h2 className="mb-2 flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Star className="h-3.5 w-3.5 fill-amber-500 text-amber-500" />
                {t("raceDetail.favorites")} ({favorites.length})
              </h2>
              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {favorites.slice(0, 12).map((fav) => (
                  <div
                    key={fav.id}
                    className="flex items-center justify-between gap-2 rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CountryBadge code={fav.riderNationality} compact />
                        {fav.riderSlug ? (
                          <Link
                            href={`/riders/${fav.riderSlug}`}
                            prefetch={false}
                            className="truncate font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {fav.riderName}
                          </Link>
                        ) : (
                          <span className="truncate font-semibold text-ink">
                            {fav.riderName}
                          </span>
                        )}
                      </div>
                      {fav.teamName ? (
                        <div className="truncate text-[11px] text-ink-muted">
                          {fav.teamName}
                        </div>
                      ) : null}
                    </div>
                    <div
                      className="flex items-center gap-0.5 text-amber-500 shrink-0"
                      aria-label={`${fav.favoriteStars} stars`}
                    >
                      {Array.from(
                        { length: Math.min(5, Math.max(1, fav.favoriteStars || 1)) },
                        (_, i) => (
                          <Star
                            key={i}
                            className="h-3 w-3 fill-amber-500 text-amber-500"
                          />
                        )
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {/* Startlist Search & Mode Switch */}
          {startlist.length === 0 ? (
            <EmptyState
              title={t("raceDetail.noStartlistYet")}
              showSyncCta={false}
              compact
            />
          ) : (
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 max-w-sm">
                  <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
                  <input
                    type="search"
                    value={startlistQuery}
                    onChange={(e) => setStartlistQuery(e.target.value)}
                    placeholder={t("riders.searchPlaceholder")}
                    className="w-full rounded border border-line bg-surface py-1.5 pl-8 pr-2.5 text-xs text-ink"
                  />
                </div>

                <div className="inline-flex rounded border border-line bg-surface p-0.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setStartlistMode("teams")}
                    className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                      startlistMode === "teams"
                        ? "bg-accent text-white"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {t("common.teams")} ({startlistByTeam.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setStartlistMode("table")}
                    className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                      startlistMode === "table"
                        ? "bg-accent text-white"
                        : "text-ink-secondary hover:text-ink"
                    }`}
                  >
                    {t("calendar.listView")} ({filteredStartlist.length})
                  </button>
                </div>
              </div>

              {startlistMode === "teams" ? (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-3">
                  {startlistByTeam.map(([teamName, members]) => (
                    <div
                      key={teamName}
                      className="overflow-hidden rounded-md border border-line bg-surface"
                    >
                      <div className="border-b border-line bg-surface-subtle/70 px-3 py-1.5 text-xs font-bold text-ink">
                        {members[0]?.teamSlug ? (
                          <Link
                            href={`/teams/${members[0].teamSlug}`}
                            prefetch={false}
                            className="hover:text-accent hover:underline"
                          >
                            {teamName}
                          </Link>
                        ) : (
                          teamName
                        )}
                      </div>
                      <ul className="divide-y divide-line text-xs">
                        {members.map((m) => (
                          <li
                            key={m.id}
                            className="flex items-center justify-between gap-2 px-3 py-1.5 hover:bg-surface-hover"
                          >
                            <div className="flex min-w-0 items-center gap-1.5">
                              {m.bibNumber ? (
                                <span className="w-7 font-mono text-[11px] text-ink-muted tnum">
                                  {m.bibNumber}
                                </span>
                              ) : null}
                              <CountryBadge
                                code={m.riderNationality}
                                showFlag={false}
                                compact
                              />
                              {m.riderSlug ? (
                                <Link
                                  href={`/riders/${m.riderSlug}`}
                                  prefetch={false}
                                  className="truncate font-medium text-ink hover:text-accent hover:underline"
                                >
                                  {m.riderName}
                                </Link>
                              ) : (
                                <span className="truncate font-medium text-ink">
                                  {m.riderName}
                                </span>
                              )}
                            </div>
                            {m.favoriteStars > 0 ? (
                              <span className="font-mono text-[10px] text-amber-500">
                                {"★".repeat(Math.min(5, m.favoriteStars))}
                              </span>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="overflow-hidden rounded-md border border-line bg-surface">
                  <div className="ucs-scroll">
                    <table className="ucs-table">
                      <thead>
                        <tr>
                          <th className="w-[54px]">{t("raceDetail.bib")}</th>
                          <th>{t("common.rider")}</th>
                          <th className="w-[64px]">{t("common.nation")}</th>
                          <th>{t("common.team")}</th>
                          <th className="w-[90px]">{t("common.status")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {filteredStartlist.map((m) => (
                          <tr key={m.id}>
                            <td className="font-mono text-xs text-ink-muted tnum">
                              {m.bibNumber || "—"}
                            </td>
                            <td>
                              {m.riderSlug ? (
                                <Link
                                  href={`/riders/${m.riderSlug}`}
                                  prefetch={false}
                                  className="font-semibold text-ink hover:text-accent hover:underline"
                                >
                                  {m.riderName}
                                </Link>
                              ) : (
                                <span className="font-semibold text-ink">
                                  {m.riderName}
                                </span>
                              )}
                            </td>
                            <td>
                              <CountryBadge code={m.riderNationality} compact />
                            </td>
                            <td className="text-ink-secondary">
                              {m.teamSlug && m.teamName ? (
                                <Link
                                  href={`/teams/${m.teamSlug}`}
                                  prefetch={false}
                                  className="hover:text-accent hover:underline"
                                >
                                  {m.teamName}
                                </Link>
                              ) : (
                                m.teamName || "—"
                              )}
                            </td>
                            <td className="text-xs text-ink-muted">
                              {m.status || "confirmed"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </section>
          )}
        </div>
      ) : null}

      {/* TAB 4: HISTORICAL WINNERS */}
      {activeTab === "history" ? (
        <section className="space-y-3">
          {history.length === 0 ? (
            <div className="rounded-md border border-dashed border-line-strong bg-surface p-6 text-center">
              <p className="text-sm font-medium text-ink">
                {t("raceDetail.noHistoryYet")}
              </p>
              <button
                type="button"
                onClick={() => void handleHydrate()}
                disabled={hydrating}
                className="mt-3 inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${hydrating ? "animate-spin" : ""}`}
                />
                {t("raceDetail.hydrateDetails")}
              </button>
            </div>
          ) : (
            <div className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[70px]">{t("raceDetail.year")}</th>
                      <th>{t("calendar.winner")}</th>
                      <th>{t("common.team")}</th>
                      <th>{t("raceDetail.runnerUp")}</th>
                      <th>{t("raceDetail.thirdPlace")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {history.map((h) => (
                      <tr key={h.id}>
                        <td className="font-mono text-xs font-bold text-ink tnum">
                          {h.year}
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <CountryBadge code={h.winnerNationality} compact />
                            {h.winnerSlug ? (
                              <Link
                                href={`/riders/${h.winnerSlug}`}
                                prefetch={false}
                                className="font-semibold text-ink hover:text-accent hover:underline"
                              >
                                {h.winnerName}
                              </Link>
                            ) : (
                              <span className="font-semibold text-ink">
                                {h.winnerName}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="text-ink-secondary">
                          {h.winnerTeam || "—"}
                        </td>
                        <td className="text-ink-secondary">
                          {h.secondName || "—"}
                        </td>
                        <td className="text-ink-secondary">
                          {h.thirdName || "—"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : null}

      {/* TAB 5: TV & STREAMING */}
      {activeTab === "tv" ? (
        <section className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setTvCountryFilter("all")}
                className={`rounded border px-2 py-1 text-xs font-medium cursor-pointer ${
                  tvCountryFilter === "all"
                    ? "border-accent bg-accent text-white"
                    : "border-line bg-surface text-ink-secondary hover:text-ink"
                }`}
              >
                {t("tv.allCountries")} ({tvBroadcasts.length})
              </button>
              {tvCountries.map((cc) => (
                <button
                  key={cc}
                  type="button"
                  onClick={() => setTvCountryFilter(cc)}
                  className={`rounded border px-2 py-1 font-mono text-xs font-medium cursor-pointer ${
                    tvCountryFilter === cc
                      ? "border-accent bg-accent text-white"
                      : "border-line bg-surface text-ink-secondary hover:text-ink"
                  }`}
                >
                  {cc}
                </button>
              ))}
            </div>

            <button
              type="button"
              id="race-add-tv-btn"
              onClick={() => {
                setEditingBroadcast(null);
                setTvModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5" />
              {t("raceDetail.addTvForRace")}
            </button>
          </div>

          {filteredBroadcasts.length === 0 ? (
            <EmptyState
              title={t("raceDetail.noTvYet")}
              description={t("tv.preservedOnSync")}
              showSyncCta={false}
              compact
            />
          ) : (
            <div className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[96px]">{t("common.date")}</th>
                      <th className="w-[110px]">{t("tv.broadcastTime")}</th>
                      <th className="w-[74px]">{t("common.country")}</th>
                      <th>{t("tv.broadcaster")}</th>
                      <th className="w-[92px]">{t("tv.accessTypeFilter")}</th>
                      <th>{t("common.link")}</th>
                      <th className="w-[46px] text-right">{t("common.edit")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredBroadcasts.map((b) => (
                      <tr key={b.id}>
                        <td className="font-mono text-xs text-ink-secondary whitespace-nowrap tnum">
                          {formatDate(b.date, lang, { includeYear: false })}
                        </td>
                        <td className="font-mono text-xs font-semibold text-ink whitespace-nowrap tnum">
                          {b.startTimeUtc
                            ? formatTime(b.startTimeUtc, timezone, lang)
                            : "—"}
                          {b.endTimeUtc
                            ? `–${formatTime(b.endTimeUtc, timezone, lang)}`
                            : ""}
                        </td>
                        <td>
                          <CountryBadge
                            code={b.countryCode}
                            nameFallback={b.countryName}
                            compact
                          />
                        </td>
                        <td>
                          <div className="flex items-center gap-1.5">
                            <span className="font-medium text-ink">
                              {b.broadcaster}
                            </span>
                            {b.isManual ? (
                              <span className="rounded bg-accent-soft px-1 py-px font-mono text-[9.5px] font-semibold text-accent-ink dark:text-amber-300">
                                {t("tv.manualBadge")}
                              </span>
                            ) : null}
                          </div>
                          {b.notes ? (
                            <div className="text-[11px] text-ink-muted">
                              {b.notes}
                            </div>
                          ) : null}
                        </td>
                        <td>
                          <AccessTypePill accessType={b.accessType} />
                        </td>
                        <td>
                          <div className="flex items-center gap-2 text-xs">
                            {b.streamUrl ? (
                              <a
                                href={b.streamUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 font-semibold text-emerald-700 hover:underline dark:text-emerald-400"
                              >
                                {t("tv.watchLive")}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}
                            {b.guideUrl ? (
                              <a
                                href={b.guideUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-ink-secondary hover:text-accent hover:underline"
                              >
                                {t("tv.tvGuide")}
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            ) : null}
                            {!b.streamUrl && !b.guideUrl ? (
                              <span className="text-ink-muted">—</span>
                            ) : null}
                          </div>
                        </td>
                        <td className="text-right">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingBroadcast(b);
                              setTvModalOpen(true);
                            }}
                            aria-label={t("tv.editBroadcast")}
                            className="inline-flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-ink cursor-pointer"
                          >
                            <Pencil className="h-3.5 w-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </section>
      ) : null}

      <TvBroadcastModal
        isOpen={tvModalOpen}
        onClose={() => setTvModalOpen(false)}
        onSaved={() => void refreshDetailFromApi()}
        initialBroadcast={editingBroadcast}
        presetRace={{
          id: race.id,
          name: race.name,
          date: race.startDate,
        }}
      />
    </div>
  );
}
