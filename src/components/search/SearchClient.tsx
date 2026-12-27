"use client";

import React, { useState } from "react";
import Link from "next/link";
import { Calendar, Search, Shield, Tv, Users } from "lucide-react";
import { formatDate, formatTime } from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { DisciplineBadge, GenderAgeBadge } from "@/components/ui/DisciplineBadge";
import { EmptyState } from "@/components/ui/EmptyState";
import { AccessTypePill } from "@/components/ui/TvBroadcastBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import type { GlobalSearchResultDto } from "@/lib/types";

interface SearchClientProps {
  initialData: GlobalSearchResultDto;
}

export function SearchClient({ initialData }: SearchClientProps) {
  const { lang, timezone, t } = useApp();

  const [query, setQuery] = useState(initialData.query);
  const [data, setData] = useState<GlobalSearchResultDto>(initialData);
  const [loading, setLoading] = useState(false);

  const runSearch = async (q: string) => {
    const trimmed = q.trim();
    window.history.replaceState(
      null,
      "",
      trimmed ? `/search?q=${encodeURIComponent(trimmed)}` : "/search"
    );
    if (!trimmed) {
      setData({
        query: "",
        races: [],
        riders: [],
        teams: [],
        broadcasts: [],
        totalCount: 0,
      });
      return;
    }

    setLoading(true);
    try {
      const res = await fetch(
        `/api/search?q=${encodeURIComponent(trimmed)}&limit=25`,
        { cache: "no-store" }
      );
      if (res.ok) {
        setData((await res.json()) as GlobalSearchResultDto);
      }
    } catch {
      // Ignore error
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runSearch(query);
  };

  return (
    <div className="space-y-4">
      <div className="border-b border-line pb-3">
        <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
          <Search className="h-5 w-5 text-accent" aria-hidden="true" />
          {t("search.title")}
        </h1>
      </div>

      {/* Search Form */}
      <form
        onSubmit={handleSubmit}
        role="search"
        className="flex items-center gap-2 rounded-md border border-line bg-surface p-3"
      >
        <div className="relative flex-1">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
          <input
            id="search-page-input"
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t("search.placeholder")}
            autoFocus
            className="w-full rounded border border-line bg-surface-subtle py-2 pl-9 pr-3 text-sm text-ink placeholder:text-ink-muted focus:border-accent focus:bg-surface focus:outline-none"
          />
        </div>
        <button
          type="submit"
          id="search-page-submit"
          disabled={loading}
          className="rounded bg-accent px-4 py-2 text-xs font-semibold text-white hover:bg-accent-bright disabled:opacity-60 cursor-pointer"
        >
          {loading ? t("common.loading") : t("common.search")}
        </button>
      </form>

      {!data.query ? (
        <div className="rounded-md border border-dashed border-line-strong bg-surface px-6 py-8 text-center text-xs text-ink-secondary">
          {t("search.minChars")}
        </div>
      ) : data.totalCount === 0 ? (
        <EmptyState
          title={t("search.noResults", { query: data.query })}
          showSyncCta
        />
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Races */}
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Calendar className="h-3.5 w-3.5 text-accent" />
                {t("search.races")} ({data.races.length})
              </h2>
            </div>
            {data.races.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">{t("common.none")}</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {data.races.map((r) => (
                  <li
                    key={r.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CountryBadge code={r.countryCode} compact />
                        <Link
                          href={`/races/${r.slug}`}
                          className="truncate font-semibold text-ink hover:text-accent hover:underline"
                        >
                          {r.name}
                        </Link>
                      </div>
                      <div className="mt-0.5 flex items-center gap-1">
                        <UciClassBadge uciClass={r.uciClass} />
                        <DisciplineBadge discipline={r.discipline} compact />
                        <GenderAgeBadge gender={r.gender} compact />
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-ink-secondary shrink-0 tnum">
                      {formatDate(r.startDate, lang, { includeYear: true })}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Riders */}
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Users className="h-3.5 w-3.5 text-accent" />
                {t("search.riders")} ({data.riders.length})
              </h2>
            </div>
            {data.riders.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">{t("common.none")}</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {data.riders.map((rd) => (
                  <li
                    key={rd.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <CountryBadge code={rd.nationality} compact />
                      <Link
                        href={`/riders/${rd.slug}`}
                        className="truncate font-semibold text-ink hover:text-accent hover:underline"
                      >
                        {rd.fullName}
                      </Link>
                    </div>
                    <span className="truncate max-w-[180px] text-[11px] text-ink-secondary">
                      {rd.teamName || "—"}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Teams */}
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Shield className="h-3.5 w-3.5 text-accent" />
                {t("search.teams")} ({data.teams.length})
              </h2>
            </div>
            {data.teams.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">{t("common.none")}</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {data.teams.map((tm) => (
                  <li
                    key={tm.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="flex min-w-0 items-center gap-1.5">
                      <CountryBadge code={tm.countryCode} compact />
                      <Link
                        href={`/teams/${tm.slug}`}
                        className="truncate font-semibold text-ink hover:text-accent hover:underline"
                      >
                        {tm.name}
                      </Link>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {tm.code ? (
                        <span className="font-mono text-[11px] text-ink-muted">
                          {tm.code}
                        </span>
                      ) : null}
                      <UciClassBadge uciClass={tm.category} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* TV Broadcasts */}
          <section className="overflow-hidden rounded-md border border-line bg-surface">
            <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
              <h2 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-ink">
                <Tv className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                {t("search.broadcasters")} ({data.broadcasts.length})
              </h2>
            </div>
            {data.broadcasts.length === 0 ? (
              <p className="p-3 text-xs text-ink-muted">{t("common.none")}</p>
            ) : (
              <ul className="divide-y divide-line text-xs">
                {data.broadcasts.map((b) => (
                  <li
                    key={b.id}
                    className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <CountryBadge code={b.countryCode} compact />
                        <span className="font-semibold text-ink">
                          {b.broadcaster}
                        </span>
                        <AccessTypePill accessType={b.accessType} />
                      </div>
                      <div className="mt-0.5 truncate text-[11px] text-ink-secondary">
                        {b.raceSlug ? (
                          <Link
                            href={`/races/${b.raceSlug}`}
                            className="hover:text-accent hover:underline"
                          >
                            {b.raceName}
                          </Link>
                        ) : (
                          b.raceName
                        )}
                      </div>
                    </div>
                    <span className="font-mono text-[11px] text-ink-secondary shrink-0 tnum">
                      {formatDate(b.date, lang, { includeYear: false })}{" "}
                      {b.startTimeUtc
                        ? formatTime(b.startTimeUtc, timezone, lang)
                        : ""}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      )}
    </div>
  );
}
