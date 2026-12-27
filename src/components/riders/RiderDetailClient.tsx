"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Calendar,
  RefreshCw,
  Trophy,
} from "lucide-react";
import {
  calculateAge,
  formatDate,
  formatGapSeconds,
  formatNumber,
  formatPoints,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge, GenderAgeBadge } from "@/components/ui/DisciplineBadge";
import { JerseyBadge } from "@/components/ui/JerseyBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import type { ClassificationType, RiderDetailDto } from "@/lib/types";

function getCompactClassificationLabel(
  cls: ClassificationType,
  lang: "de" | "en"
): { label: string; style: string } | null {
  switch (cls) {
    case "gc":
      return {
        label: "GC",
        style:
          "border-amber-500/45 bg-amber-500/12 text-amber-800 dark:border-amber-400/40 dark:bg-amber-500/18 dark:text-amber-300",
      };
    case "points":
      return {
        label: lang === "en" ? "Points" : "Punkte",
        style:
          "border-emerald-600/35 bg-emerald-600/10 text-emerald-800 dark:border-emerald-400/35 dark:bg-emerald-500/15 dark:text-emerald-300",
      };
    case "kom":
      return {
        label: lang === "en" ? "KOM" : "Berg",
        style:
          "border-red-600/35 bg-red-600/10 text-red-700 dark:border-red-400/35 dark:bg-red-500/15 dark:text-red-300",
      };
    case "youth":
      return {
        label: lang === "en" ? "Youth" : "Nachwuchs",
        style:
          "border-line-strong bg-surface-subtle text-ink-secondary",
      };
    case "stage":
      return {
        label: lang === "en" ? "Stage" : "Etappe",
        style:
          "border-sky-600/30 bg-sky-600/10 text-sky-800 dark:border-sky-400/30 dark:bg-sky-500/15 dark:text-sky-300",
      };
    case "team":
      return {
        label: "Team",
        style: "border-line bg-surface-subtle text-ink-secondary",
      };
    default:
      return null;
  }
}

interface RiderDetailClientProps {
  initialDetail: RiderDetailDto;
}

export function RiderDetailClient({ initialDetail }: RiderDetailClientProps) {
  const router = useRouter();
  const { lang, t } = useApp();

  const [detail, setDetail] = useState<RiderDetailDto>(initialDetail);
  const [seasonFilter, setSeasonFilter] = useState<string>("all");
  const [disciplineFilter, setDisciplineFilter] = useState<string>("all");
  const [hydrating, setHydrating] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const { rider, team, results, upcomingRaces } = detail;
  const age = calculateAge(rider.birthDate);

  const availableSeasons = useMemo(() => {
    const set = new Set<number>();
    for (const r of results) set.add(r.raceSeason);
    return Array.from(set).sort((a, b) => b - a);
  }, [results]);

  const filteredResults = useMemo(() => {
    return results.filter((r) => {
      if (seasonFilter !== "all" && String(r.raceSeason) !== seasonFilter) {
        return false;
      }
      if (disciplineFilter !== "all" && r.raceDiscipline !== disciplineFilter) {
        return false;
      }
      return true;
    });
  }, [results, seasonFilter, disciplineFilter]);

  const handleHydrate = async () => {
    if (hydrating) return;
    setHydrating(true);
    setStatusMessage(null);
    try {
      await fetch(`/api/riders/${encodeURIComponent(rider.slug)}/hydrate`, {
        method: "POST",
      });
      const res = await fetch(`/api/riders/${encodeURIComponent(rider.slug)}`, {
        cache: "no-store",
      });
      if (res.ok) {
        setDetail((await res.json()) as RiderDetailDto);
      }
      router.refresh();
      setStatusMessage(
        lang === "en"
          ? "Rider profile refreshed."
          : "Fahrerprofil aktualisiert."
      );
    } catch {
      setStatusMessage(t("errors.networkError"));
    } finally {
      setHydrating(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-ink-secondary">
        <Link
          href="/riders"
          className="inline-flex items-center gap-1 hover:text-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("nav.riders")}
        </Link>
        <span className="text-ink-muted">/</span>
        <span className="text-ink-muted">{rider.fullName}</span>
      </div>

      {/* Rider Header Card */}
      <section className="rounded-md border border-line bg-surface p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <CountryBadge code={rider.nationality} showName />
              {rider.disciplines.map((d) => (
                <DisciplineBadge key={d} discipline={d} />
              ))}
              <GenderAgeBadge gender={rider.gender} />
              {rider.specialty ? (
                <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[11px] font-medium text-ink-secondary">
                  {rider.specialty}
                </span>
              ) : null}
            </div>

            <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
              {rider.fullName}
            </h1>

            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-ink-secondary">
              {team ? (
                <span>
                  {t("common.team")}:{" "}
                  <Link
                    href={`/teams/${team.slug}`}
                    className="font-semibold text-ink hover:text-accent hover:underline"
                  >
                    {team.name}
                  </Link>
                </span>
              ) : rider.teamName ? (
                <span>
                  {t("common.team")}:{" "}
                  <span className="font-semibold text-ink">
                    {rider.teamName}
                  </span>
                </span>
              ) : null}

              {rider.birthDate ? (
                <span className="font-mono tnum">
                  {formatDate(rider.birthDate, lang, { includeYear: true })}
                  {age !== null ? ` (${t("riders.ageYears", { age })})` : ""}
                </span>
              ) : null}
              {rider.birthPlace ? <span>{rider.birthPlace}</span> : null}
              {rider.heightCm ? (
                <span className="font-mono tnum">{rider.heightCm} cm</span>
              ) : null}
              {rider.weightKg ? (
                <span className="font-mono tnum">{rider.weightKg} kg</span>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <WatchlistButton
              id="rider-detail-watchlist-btn"
              entityType="rider"
              entitySlug={rider.slug}
              entityName={rider.fullName}
              meta={{
                nationality: rider.nationality,
                teamName: rider.teamName,
              }}
              variant="button"
            />
            <button
              type="button"
              id="rider-hydrate-btn"
              onClick={() => void handleHydrate()}
              disabled={hydrating}
              className="inline-flex items-center gap-1.5 rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${hydrating ? "animate-spin" : ""}`}
              />
              <span>
                {lang === "en" ? "Load details" : "Details nachladen"}
              </span>
            </button>
          </div>
        </div>

        {/* Key Ranking & Career Stat Strip */}
        <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 sm:grid-cols-4">
          <div className="rounded border border-line bg-surface-subtle px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
              {t("riders.uciRoadRank")}
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-ink tnum">
              {rider.uciRoadRank ? `#${rider.uciRoadRank}` : "—"}
              {rider.uciRoadPoints ? (
                <span className="ml-1.5 text-xs font-normal text-ink-secondary">
                  {formatPoints(rider.uciRoadPoints, lang)} {t("common.ptsShort")}
                </span>
              ) : null}
            </div>
          </div>

          <div className="rounded border border-line bg-surface-subtle px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
              {t("riders.uciCxRank")}
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-ink tnum">
              {rider.uciCxRank ? `#${rider.uciCxRank}` : "—"}
              {rider.uciCxPoints ? (
                <span className="ml-1.5 text-xs font-normal text-ink-secondary">
                  {formatPoints(rider.uciCxPoints, lang)} {t("common.ptsShort")}
                </span>
              ) : null}
            </div>
          </div>

          <div className="rounded border border-line bg-surface-subtle px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
              {t("riders.careerWins")}
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-accent tnum">
              {formatNumber(rider.careerWins, lang)}
            </div>
          </div>

          <div className="rounded border border-line bg-surface-subtle px-3 py-2">
            <div className="text-[10.5px] font-semibold uppercase tracking-wide text-ink-muted">
              {t("riders.recentResults")}
            </div>
            <div className="mt-0.5 font-mono text-base font-bold text-ink tnum">
              {results.length}
            </div>
          </div>
        </div>

        {statusMessage ? (
          <div className="mt-3 rounded border border-amber-500/35 bg-accent-soft px-3 py-1.5 text-xs text-accent-ink dark:text-amber-300">
            {statusMessage}
          </div>
        ) : null}
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        {/* Left: Season Results */}
        <section className="overflow-hidden rounded-md border border-line bg-surface">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              {t("riders.recentResults")} ({filteredResults.length})
            </h2>
            <div className="flex items-center gap-1.5">
              <select
                aria-label={t("calendar.season")}
                value={seasonFilter}
                onChange={(e) => setSeasonFilter(e.target.value)}
                className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink"
              >
                <option value="all">{t("common.all")}</option>
                {availableSeasons.map((y) => (
                  <option key={y} value={String(y)}>
                    {y}
                  </option>
                ))}
              </select>
              <select
                aria-label={t("riders.discipline")}
                value={disciplineFilter}
                onChange={(e) => setDisciplineFilter(e.target.value)}
                className="rounded border border-line bg-surface px-2 py-1 text-xs text-ink"
              >
                <option value="all">{t("common.all")}</option>
                <option value="road">{t("common.road")}</option>
                <option value="cyclocross">{t("common.cyclocross")}</option>
              </select>
            </div>
          </div>

          {filteredResults.length === 0 ? (
            <p className="p-4 text-xs text-ink-muted">
              {t("riders.noResults")}
            </p>
          ) : (
            <div className="ucs-scroll">
              <table className="ucs-table">
                <thead>
                  <tr>
                    <th className="w-[88px]">{t("common.date")}</th>
                    <th className="w-[52px]">{t("common.rank")}</th>
                    <th>{t("common.race")}</th>
                    <th className="w-[68px]">UCI</th>
                    <th className="w-[96px] text-right">
                      {t("raceDetail.time")}
                    </th>
                    <th className="w-[62px] text-right">
                      {t("raceDetail.uciPoints")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {filteredResults.map((res) => {
                    const clsBadge = getCompactClassificationLabel(
                      res.classification,
                      lang
                    );
                    const stageLabel = res.stageNumber
                      ? lang === "en"
                        ? `Stage ${res.stageNumber}`
                        : `Etappe ${res.stageNumber}`
                      : null;

                    return (
                      <tr key={res.id}>
                        <td className="font-mono text-xs text-ink-secondary whitespace-nowrap tnum">
                          {formatDate(res.raceDate, lang, { includeYear: true })}
                        </td>
                        <td className="font-mono text-xs font-bold tnum">
                          <span
                            className={
                              res.rank === 1
                                ? "text-amber-600 dark:text-amber-400"
                                : res.rank && res.rank <= 3
                                  ? "text-ink"
                                  : "text-ink-secondary"
                            }
                          >
                            {res.rankLabel ?? res.rank ?? "—"}
                          </span>
                        </td>
                        <td>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <CountryBadge code={res.raceCountryCode} compact />
                            <Link
                              href={`/races/${res.raceSlug}`}
                              prefetch={false}
                              className="font-medium text-ink hover:text-accent hover:underline"
                            >
                              {res.raceName}
                            </Link>
                            {clsBadge ? (
                              <span
                                className={`inline-flex items-center gap-1 rounded border px-1.5 py-px text-[10px] font-semibold leading-tight whitespace-nowrap ${clsBadge.style}`}
                              >
                                {res.classification !== "stage" ? (
                                  <JerseyBadge
                                    classification={res.classification}
                                    size={11}
                                  />
                                ) : null}
                                <span>
                                  {res.classification === "stage" && stageLabel
                                    ? stageLabel
                                    : clsBadge.label}
                                </span>
                              </span>
                            ) : null}
                            {res.classification !== "stage" && stageLabel ? (
                              <span className="rounded border border-line bg-surface-subtle px-1 py-px font-mono text-[10px] text-ink-muted whitespace-nowrap">
                                {stageLabel}
                              </span>
                            ) : null}
                          </div>
                          {res.stageName && res.stageName !== stageLabel ? (
                            <div className="mt-0.5 text-[11px] text-ink-muted">
                              {res.stageName}
                            </div>
                          ) : null}
                        </td>
                      <td>
                        <UciClassBadge uciClass={res.raceUciClass} />
                      </td>
                      <td className="text-right font-mono text-xs text-ink-secondary whitespace-nowrap tnum">
                        {res.timeText
                          ? res.timeText
                          : res.gapSeconds !== null
                            ? formatGapSeconds(res.gapSeconds)
                            : "—"}
                      </td>
                        <td className="text-right font-mono text-xs text-ink-secondary tnum">
                          {res.uciPoints !== null
                            ? formatPoints(res.uciPoints, lang)
                            : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Right Sidebar: Palmarès + Upcoming Program */}
        <aside className="space-y-4">
          {/* Palmarès */}
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
              <Trophy className="h-3.5 w-3.5 text-accent" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                {t("riders.palmares")}
              </h2>
            </div>
            {rider.palmares.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">
                {t("riders.noPalmares")}
              </p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {rider.palmares.map((item, idx) => (
                  <li
                    key={`${item.raceName}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ink">
                        {item.count && item.count > 1 ? (
                          <span className="mr-1 font-mono font-bold text-accent">
                            {item.count}×
                          </span>
                        ) : null}
                        {item.raceSlug ? (
                          <Link
                            href={`/races/${item.raceSlug}`}
                            className="hover:text-accent hover:underline"
                          >
                            {item.raceName}
                          </Link>
                        ) : (
                          item.raceName
                        )}
                      </div>
                      {item.result ? (
                        <div className="text-[11px] text-ink-muted">
                          {item.result}
                        </div>
                      ) : null}
                    </div>
                    {item.year ? (
                      <span className="font-mono text-[11px] text-ink-muted shrink-0 tnum">
                        {item.year}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Upcoming Race Program */}
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
              <Calendar className="h-3.5 w-3.5 text-accent" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                {t("riders.upcomingProgram")}
              </h2>
            </div>
            {upcomingRaces.length === 0 && rider.upcomingProgram.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">
                {t("riders.noProgram")}
              </p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {upcomingRaces.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <Link
                        href={`/races/${r.slug}`}
                        className="block truncate font-medium text-ink hover:text-accent hover:underline"
                      >
                        {r.name}
                      </Link>
                      <div className="mt-0.5 flex items-center gap-1.5">
                        <CountryBadge code={r.countryCode} compact />
                        <UciClassBadge uciClass={r.uciClass} />
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-ink-secondary shrink-0 tnum">
                      {formatDate(r.startDate, lang, { includeYear: false })}
                    </span>
                  </li>
                ))}
                {rider.upcomingProgram.map((item, idx) => (
                  <li
                    key={`prog-${item.raceName}-${idx}`}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      {item.raceSlug ? (
                        <Link
                          href={`/races/${item.raceSlug}`}
                          className="block truncate font-medium text-ink hover:text-accent hover:underline"
                        >
                          {item.raceName}
                        </Link>
                      ) : (
                        <span className="block truncate font-medium text-ink">
                          {item.raceName}
                        </span>
                      )}
                      {item.uciClass ? (
                        <div className="mt-0.5">
                          <UciClassBadge uciClass={item.uciClass} />
                        </div>
                      ) : null}
                    </div>
                    {item.startDate ? (
                      <span className="font-mono text-[11px] text-ink-secondary shrink-0 tnum">
                        {formatDate(item.startDate, lang, {
                          includeYear: false,
                        })}
                      </span>
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
