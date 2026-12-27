"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  ChevronLeft,
  ChevronRight,
  RotateCcw,
  Search,
  Shield,
  Star,
} from "lucide-react";
import { formatNumber, formatPoints } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge, GenderAgeBadge } from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import type { TeamsResponseDto } from "@/lib/types";

export interface TeamsInitialFilters {
  search: string;
  discipline: string;
  gender: string;
  category: string;
}

interface TeamsClientProps {
  initialData: TeamsResponseDto;
  initialFilters: TeamsInitialFilters;
}

const CATEGORIES = ["all", "WT", "WWT", "PRT", "CT", "CX"] as const;

export function TeamsClient({ initialData, initialFilters }: TeamsClientProps) {
  const { lang, t } = useApp();

  const [data, setData] = useState<TeamsResponseDto>(initialData);
  const [filters, setFilters] = useState<TeamsInitialFilters>(initialFilters);
  const [searchDraft, setSearchDraft] = useState(initialFilters.search);
  const [offset, setOffset] = useState(initialData.offset);
  const [loading, setLoading] = useState(false);

  const pageSize = 50;

  const fetchTeams = useCallback(
    async (next: TeamsInitialFilters, nextOffset: number) => {
      setLoading(true);
      try {
        const params = new URLSearchParams();
        if (next.search.trim()) params.set("search", next.search.trim());
        if (next.discipline !== "all") params.set("discipline", next.discipline);
        if (next.gender !== "all") params.set("gender", next.gender);
        if (next.category !== "all") params.set("category", next.category);
        params.set("limit", String(pageSize));
        params.set("offset", String(nextOffset));

        const qs = params.toString();
        window.history.replaceState(null, "", qs ? `/teams?${qs}` : "/teams");

        const res = await fetch(`/api/teams?${qs}`, { cache: "no-store" });
        if (res.ok) {
          setData((await res.json()) as TeamsResponseDto);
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
    if (searchDraft === filters.search) return;
    const timer = window.setTimeout(() => {
      const next = { ...filters, search: searchDraft };
      setFilters(next);
      setOffset(0);
      void fetchTeams(next, 0);
    }, 240);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchDraft]);

  const updateFilter = <K extends keyof TeamsInitialFilters>(
    key: K,
    value: TeamsInitialFilters[K]
  ) => {
    const next = { ...filters, [key]: value };
    setFilters(next);
    setOffset(0);
    void fetchTeams(next, 0);
  };

  const resetFilters = () => {
    const next: TeamsInitialFilters = {
      search: "",
      discipline: "all",
      gender: "all",
      category: "all",
    };
    setSearchDraft("");
    setFilters(next);
    setOffset(0);
    void fetchTeams(next, 0);
  };

  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));
  const currentPage = Math.floor(offset / pageSize) + 1;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Shield className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("teams.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("teams.subtitle")}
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
              id="teams-search"
              type="search"
              value={searchDraft}
              onChange={(e) => setSearchDraft(e.target.value)}
              placeholder={t("teams.searchPlaceholder")}
              className="w-full rounded border border-line bg-surface-subtle py-1.5 pl-8 pr-2.5 text-xs text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
            />
          </div>

          <select
            id="teams-discipline"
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
            id="teams-gender"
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
            id="teams-category"
            aria-label={t("teams.category")}
            value={filters.category}
            onChange={(e) => updateFilter("category", e.target.value)}
            className="rounded border border-line bg-surface-subtle px-2 py-1.5 font-mono text-xs text-ink"
          >
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>
                {c === "all" ? `${t("teams.category")}: ${t("common.all")}` : c}
              </option>
            ))}
          </select>

          <button
            type="button"
            id="teams-reset-btn"
            onClick={resetFilters}
            className="inline-flex items-center justify-center gap-1 rounded border border-line bg-surface px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:bg-surface-hover hover:text-ink cursor-pointer"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            {t("common.reset")}
          </button>
        </div>
      </div>

      {/* Table */}
      <div className="overflow-hidden rounded-md border border-line bg-surface">
        {loading ? (
          <div className="border-b border-line bg-surface-subtle px-3 py-1.5 text-[11px] text-ink-muted">
            {t("common.loading")}
          </div>
        ) : null}

        {data.items.length === 0 ? (
          <div className="p-5">
            <EmptyState
              title={t("teams.noTeams")}
              onResetFilters={resetFilters}
              showSyncCta
            />
          </div>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[62px] text-right">{t("teams.uciRank")}</th>
                  <th>{t("common.team")}</th>
                  <th className="w-[64px]">{t("teams.teamCode")}</th>
                  <th className="w-[62px]">{t("common.country")}</th>
                  <th className="w-[78px]">{t("teams.category")}</th>
                  <th className="w-[105px]">{t("calendar.discipline")}</th>
                  <th className="w-[68px] text-right">{t("teams.roster")}</th>
                  <th className="w-[90px] text-right">{t("teams.uciPoints")}</th>
                  <th className="w-[68px] text-right">{t("teams.seasonWins")}</th>
                  <th className="w-[36px] text-center" aria-label={t("nav.watchlist")}>
                    <Star className="mx-auto h-3 w-3" />
                  </th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((team) => (
                  <tr key={team.id}>
                    <td className="text-right font-mono text-xs font-bold text-ink tnum">
                      {team.uciRank ? `#${team.uciRank}` : "—"}
                    </td>
                    <td>
                      <div className="flex items-center gap-2">
                        <span
                          className="h-3 w-1.5 shrink-0 rounded-full"
                          style={{
                            backgroundColor: team.jerseyColor || "#D97706",
                          }}
                          aria-hidden="true"
                        />
                        <Link
                          href={`/teams/${team.slug}`}
                          prefetch={false}
                          className="font-semibold text-ink hover:text-accent hover:underline"
                        >
                          {team.name}
                        </Link>
                      </div>
                    </td>
                    <td className="font-mono text-xs font-semibold text-ink-secondary">
                      {team.code || "—"}
                    </td>
                    <td>
                      <CountryBadge code={team.countryCode} compact />
                    </td>
                    <td>
                      <UciClassBadge uciClass={team.category} />
                    </td>
                    <td>
                      <div className="flex items-center gap-1">
                        <DisciplineBadge discipline={team.discipline} compact />
                        <GenderAgeBadge gender={team.gender} compact />
                      </div>
                    </td>
                    <td className="text-right font-mono text-xs text-ink-secondary tnum">
                      {team.rosterCount !== undefined ? team.rosterCount : "—"}
                    </td>
                    <td className="text-right font-mono text-xs font-semibold text-ink tnum">
                      {formatPoints(team.uciPoints, lang)}
                    </td>
                    <td className="text-right font-mono text-xs font-semibold text-accent tnum">
                      {team.seasonWins > 0
                        ? formatNumber(team.seasonWins, lang)
                        : "—"}
                    </td>
                    <td className="text-center">
                      <WatchlistButton
                        entityType="team"
                        entitySlug={team.slug}
                        entityName={team.name}
                        meta={{ code: team.code, category: team.category }}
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
                  void fetchTeams(filters, nextOffset);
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
                  void fetchTeams(filters, nextOffset);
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
