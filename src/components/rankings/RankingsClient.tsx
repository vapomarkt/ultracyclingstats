"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Award, Search } from "lucide-react";
import { formatDate, formatPoints } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import type {
  Discipline,
  Gender,
  RankingType,
  UciRankingsResponseDto,
} from "@/lib/types";

interface RankingsClientProps {
  initialData: UciRankingsResponseDto;
}

export function RankingsClient({ initialData }: RankingsClientProps) {
  const { lang, t } = useApp();

  const [data, setData] = useState<UciRankingsResponseDto>(initialData);
  const [discipline, setDiscipline] = useState<Discipline>(
    initialData.discipline
  );
  const [gender, setGender] = useState<Gender>(initialData.gender);
  const [rankingType, setRankingType] = useState<RankingType>(
    initialData.rankingType
  );
  const [searchDraft, setSearchDraft] = useState("");
  const [search, setSearch] = useState("");
  const [loading, setLoading] = useState(false);

  const fetchRankings = useCallback(
    async (
      nextDiscipline: Discipline,
      nextGender: Gender,
      nextType: RankingType,
      nextSearch: string
    ) => {
      setLoading(true);
      try {
        const params = new URLSearchParams({
          discipline: nextDiscipline,
          gender: nextGender,
          rankingType: nextType,
          limit: "200",
        });
        if (nextSearch.trim()) params.set("search", nextSearch.trim());

        const qs = params.toString();
        window.history.replaceState(null, "", `/rankings?${qs}`);

        const res = await fetch(`/api/rankings?${qs}`, { cache: "no-store" });
        if (res.ok) {
          setData((await res.json()) as UciRankingsResponseDto);
        }
      } catch {
        // Keep current list
      } finally {
        setLoading(false);
      }
    },
    []
  );

  useEffect(() => {
    if (searchDraft === search) return;
    const timer = window.setTimeout(() => {
      setSearch(searchDraft);
      void fetchRankings(discipline, gender, rankingType, searchDraft);
    }, 220);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const handleDiscipline = (next: Discipline) => {
    setDiscipline(next);
    void fetchRankings(next, gender, rankingType, search);
  };

  const handleGender = (next: Gender) => {
    setGender(next);
    void fetchRankings(discipline, next, rankingType, search);
  };

  const handleRankingType = (next: RankingType) => {
    setRankingType(next);
    void fetchRankings(discipline, gender, next, search);
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Award className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("rankings.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("rankings.subtitle")}
          </p>
        </div>

        <div className="flex items-center gap-2 text-xs text-ink-secondary">
          {data.snapshotDate ? (
            <span className="rounded border border-line bg-surface px-2 py-0.5 font-mono text-[11px] tnum">
              {t("rankings.snapshotDate")}:{" "}
              {formatDate(data.snapshotDate, lang, { includeYear: true })}
            </span>
          ) : null}
          <span className="font-mono tnum">
            {t("common.resultsCount", { count: data.total })}
          </span>
        </div>
      </div>

      {/* Multi-axis Tab Controls */}
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface p-3">
        <div className="flex flex-wrap items-center gap-2">
          {/* Discipline */}
          <div
            role="group"
            aria-label={t("calendar.discipline")}
            className="inline-flex rounded border border-line bg-surface-subtle p-0.5 text-xs"
          >
            {(
              [
                ["road", t("common.road")],
                ["cyclocross", t("common.cyclocross")],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                id={`rankings-discipline-${val}`}
                onClick={() => handleDiscipline(val)}
                className={`rounded px-2.5 py-1 font-semibold cursor-pointer ${
                  discipline === val
                    ? "bg-accent text-white"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Gender */}
          <div
            role="group"
            aria-label={t("calendar.gender")}
            className="inline-flex rounded border border-line bg-surface-subtle p-0.5 text-xs"
          >
            {(
              [
                ["men", t("common.men")],
                ["women", t("common.women")],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                id={`rankings-gender-${val}`}
                onClick={() => handleGender(val)}
                className={`rounded px-2.5 py-1 font-semibold cursor-pointer ${
                  gender === val
                    ? "bg-slate-900 text-white dark:bg-slate-200 dark:text-slate-950"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {/* Ranking Type */}
          <div
            role="group"
            aria-label={t("raceDetail.category")}
            className="inline-flex rounded border border-line bg-surface-subtle p-0.5 text-xs"
          >
            {(
              [
                ["individual", t("rankings.individual")],
                ["team", t("rankings.team")],
                ["nation", t("rankings.nation")],
              ] as const
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                id={`rankings-type-${val}`}
                onClick={() => handleRankingType(val)}
                className={`rounded px-2.5 py-1 font-medium cursor-pointer ${
                  rankingType === val
                    ? "bg-surface text-ink shadow-xs font-semibold"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {/* Search */}
        <div className="relative w-full sm:w-64">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-ink-muted" />
          <input
            id="rankings-search"
            type="search"
            value={searchDraft}
            onChange={(e) => setSearchDraft(e.target.value)}
            placeholder={t("rankings.searchPlaceholder")}
            className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
          />
        </div>
      </div>

      {/* Standings Table */}
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        {loading ? (
          <div className="border-b border-line bg-surface-subtle px-3 py-1.5 text-[11px] text-ink-muted">
            {t("common.loading")}
          </div>
        ) : null}

        {data.items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={t("rankings.noRankings")}
              onResetFilters={
                search
                  ? () => {
                      setSearchDraft("");
                      setSearch("");
                      void fetchRankings(discipline, gender, rankingType, "");
                    }
                  : undefined
              }
              showSyncCta
            />
          </div>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[62px] text-right">{t("rankings.rank")}</th>
                  <th className="w-[64px] text-center">{t("rankings.change")}</th>
                  <th>{t("rankings.riderOrEntity")}</th>
                  <th className="w-[74px]">{t("rankings.nationality")}</th>
                  {rankingType === "individual" ? (
                    <th>{t("rankings.teamCol")}</th>
                  ) : null}
                  <th className="w-[100px] text-right">
                    {t("rankings.points")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((row) => {
                  const entityHref =
                    row.entitySlug && rankingType === "individual"
                      ? `/riders/${row.entitySlug}`
                      : row.entitySlug && rankingType === "team"
                        ? `/teams/${row.entitySlug}`
                        : null;

                  return (
                    <tr key={row.id}>
                      <td className="text-right font-mono text-xs font-bold text-ink tnum">
                        {row.rank}
                      </td>
                      <td className="text-center font-mono text-[11px] font-semibold tnum">
                        {row.rankDelta === null ? (
                          <span className="text-ink-muted">—</span>
                        ) : row.rankDelta > 0 ? (
                          <span className="text-emerald-700 dark:text-emerald-400">
                            ▲ +{row.rankDelta}
                          </span>
                        ) : row.rankDelta < 0 ? (
                          <span className="text-red-600 dark:text-red-400">
                            ▼ {row.rankDelta}
                          </span>
                        ) : (
                          <span className="text-ink-muted">=</span>
                        )}
                      </td>
                      <td>
                        {entityHref ? (
                          <Link
                            href={entityHref}
                            prefetch={false}
                            className="font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {row.entityName}
                          </Link>
                        ) : (
                          <span className="font-semibold text-ink">
                            {row.entityName}
                          </span>
                        )}
                      </td>
                      <td>
                        <CountryBadge code={row.nationality} compact />
                      </td>
                      {rankingType === "individual" ? (
                        <td className="text-ink-secondary">
                          {row.teamName || "—"}
                        </td>
                      ) : null}
                      <td className="text-right font-mono text-xs font-bold text-ink tnum">
                        {formatPoints(row.points, lang)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
