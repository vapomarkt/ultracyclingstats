"use client";

import React from "react";
import Link from "next/link";
import { ArrowLeft, Calendar, Trophy, Users } from "lucide-react";
import {
  calculateAge,
  formatDate,
  formatNumber,
  formatPoints,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge, GenderAgeBadge } from "@/components/ui/DisciplineBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import { WatchlistButton } from "@/components/ui/WatchlistButton";
import type { TeamDetailDto } from "@/lib/types";

interface TeamDetailClientProps {
  detail: TeamDetailDto;
}

export function TeamDetailClient({ detail }: TeamDetailClientProps) {
  const { lang, t } = useApp();
  const { team, roster, recentWins, upcomingRaces } = detail;

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 text-xs text-ink-secondary">
        <Link
          href="/teams"
          className="inline-flex items-center gap-1 hover:text-accent"
        >
          <ArrowLeft className="h-3.5 w-3.5" />
          {t("nav.teams")}
        </Link>
        <span className="text-ink-muted">/</span>
        <span className="text-ink-muted">{team.name}</span>
      </div>

      {/* Team Header */}
      <section className="overflow-hidden rounded-md border border-line bg-surface">
        <div
          className="h-1.5 w-full"
          style={{ backgroundColor: team.jerseyColor || "#D97706" }}
          aria-hidden="true"
        />
        <div className="p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {team.code ? (
                  <span className="rounded border border-line bg-surface-subtle px-1.5 py-0.5 font-mono text-xs font-bold text-ink">
                    {team.code}
                  </span>
                ) : null}
                <UciClassBadge uciClass={team.category} />
                <DisciplineBadge discipline={team.discipline} />
                <GenderAgeBadge gender={team.gender} />
                <CountryBadge code={team.countryCode} showName />
              </div>

              <h1 className="text-xl font-bold tracking-tight text-ink sm:text-2xl">
                {team.name}
              </h1>
            </div>

            <WatchlistButton
              id="team-detail-watchlist-btn"
              entityType="team"
              entitySlug={team.slug}
              entityName={team.name}
              meta={{ code: team.code, category: team.category }}
              variant="button"
            />
          </div>

          <div className="mt-4 grid grid-cols-2 gap-2 border-t border-line pt-3 sm:grid-cols-4">
            <div className="rounded border border-line bg-surface-subtle px-3 py-2">
              <div className="text-[10.5px] font-semibold uppercase text-ink-muted">
                {t("teams.uciRank")}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-ink tnum">
                {team.uciRank ? `#${team.uciRank}` : "—"}
              </div>
            </div>
            <div className="rounded border border-line bg-surface-subtle px-3 py-2">
              <div className="text-[10.5px] font-semibold uppercase text-ink-muted">
                {t("teams.uciPoints")}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-ink tnum">
                {formatPoints(team.uciPoints, lang)}
              </div>
            </div>
            <div className="rounded border border-line bg-surface-subtle px-3 py-2">
              <div className="text-[10.5px] font-semibold uppercase text-ink-muted">
                {t("teams.seasonWins")}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-accent tnum">
                {formatNumber(team.seasonWins, lang)}
              </div>
            </div>
            <div className="rounded border border-line bg-surface-subtle px-3 py-2">
              <div className="text-[10.5px] font-semibold uppercase text-ink-muted">
                {t("teams.roster")}
              </div>
              <div className="mt-0.5 font-mono text-base font-bold text-ink tnum">
                {roster.length}
              </div>
            </div>
          </div>
        </div>
      </section>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_360px]">
        {/* Roster Table */}
        <section className="overflow-hidden rounded-md border border-line bg-surface">
          <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
            <Users className="h-3.5 w-3.5 text-accent" />
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              {t("teams.roster")} ({roster.length})
            </h2>
          </div>

          {roster.length === 0 ? (
            <p className="p-4 text-xs text-ink-muted">{t("teams.noRoster")}</p>
          ) : (
            <div className="ucs-scroll">
              <table className="ucs-table">
                <thead>
                  <tr>
                    <th>{t("common.rider")}</th>
                    <th className="w-[62px]">{t("common.nation")}</th>
                    <th className="w-[60px] text-right">{t("riders.age")}</th>
                    <th>{t("riders.specialty")}</th>
                    <th className="w-[74px] text-right">UCI</th>
                    <th className="w-[64px] text-right">
                      {t("riders.careerWins")}
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {roster.map((rd) => {
                    const age = calculateAge(rd.birthDate);
                    return (
                      <tr key={rd.id}>
                        <td>
                          <Link
                            href={`/riders/${rd.slug}`}
                            prefetch={false}
                            className="font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {rd.fullName}
                          </Link>
                        </td>
                        <td>
                          <CountryBadge code={rd.nationality} compact />
                        </td>
                        <td className="text-right font-mono text-xs text-ink-secondary tnum">
                          {age !== null ? age : "—"}
                        </td>
                        <td className="text-xs text-ink-secondary">
                          {rd.specialty || "—"}
                        </td>
                        <td className="text-right font-mono text-xs font-semibold text-ink tnum">
                          {rd.uciRoadRank
                            ? `#${rd.uciRoadRank}`
                            : rd.uciCxRank
                              ? `#${rd.uciCxRank}`
                              : "—"}
                        </td>
                        <td className="text-right font-mono text-xs text-ink-secondary tnum">
                          {rd.careerWins > 0 ? rd.careerWins : "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </section>

        {/* Sidebar: Recent Wins & Upcoming Races */}
        <aside className="space-y-4">
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
              <Trophy className="h-3.5 w-3.5 text-accent" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                {t("teams.recentWins")} ({recentWins.length})
              </h2>
            </div>
            {recentWins.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">{t("teams.noWins")}</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {recentWins.slice(0, 15).map((win) => (
                  <li key={win.id} className="px-3 py-2 hover:bg-surface-hover">
                    <div className="flex items-center justify-between gap-2">
                      <Link
                        href={`/races/${win.raceSlug}`}
                        prefetch={false}
                        className="truncate font-semibold text-ink hover:text-accent hover:underline"
                      >
                        {win.raceName}
                      </Link>
                      <span className="font-mono text-[11px] text-ink-muted shrink-0 tnum">
                        {formatDate(win.raceDate, lang, { includeYear: false })}
                      </span>
                    </div>
                    <div className="mt-0.5 flex items-center justify-between text-[11px] text-ink-secondary">
                      {win.riderSlug ? (
                        <Link
                          href={`/riders/${win.riderSlug}`}
                          prefetch={false}
                          className="hover:text-accent hover:underline"
                        >
                          {win.riderName}
                        </Link>
                      ) : (
                        <span>{win.riderName}</span>
                      )}
                      {win.stageName ? (
                        <span className="truncate max-w-[140px] text-ink-muted">
                          {win.stageName}
                        </span>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {upcomingRaces.length > 0 ? (
            <section className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
                <Calendar className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  {t("teams.upcomingRaces")}
                </h2>
              </div>
              <ul className="divide-y divide-line text-xs">
                {upcomingRaces.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <Link
                      href={`/races/${r.slug}`}
                      className="truncate font-medium text-ink hover:text-accent hover:underline"
                    >
                      {r.name}
                    </Link>
                    <span className="font-mono text-[11px] text-ink-secondary shrink-0 tnum">
                      {formatDate(r.startDate, lang, { includeYear: false })}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </aside>
      </div>
    </div>
  );
}
