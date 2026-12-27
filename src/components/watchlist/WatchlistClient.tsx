"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import {
  Calendar,
  Check,
  Settings,
  Star,
  Trash2,
  Trophy,
} from "lucide-react";
import {
  COUNTRIES,
  POPULAR_TV_COUNTRIES,
  formatDate,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { UciClassBadge } from "@/components/ui/UciClassBadge";
import type {
  EnrichedWatchlistItemDto,
  Language,
  RaceDto,
  RiderResultWithRaceDto,
  ThemeMode,
} from "@/lib/types";

interface WatchlistClientProps {
  initialItems: EnrichedWatchlistItemDto[];
}

const COMMON_TIMEZONES = [
  "Europe/Berlin",
  "Europe/Vienna",
  "Europe/Zurich",
  "Europe/Brussels",
  "Europe/Amsterdam",
  "Europe/Paris",
  "Europe/London",
  "Europe/Rome",
  "Europe/Madrid",
  "America/New_York",
  "America/Los_Angeles",
  "Australia/Sydney",
  "UTC",
] as const;

export function WatchlistClient({ initialItems }: WatchlistClientProps) {
  const {
    preferences,
    lang,
    browserTimezone,
    updatePreferences,
    removeWatchlist,
    t,
  } = useApp();

  const [items, setItems] = useState<EnrichedWatchlistItemDto[]>(initialItems);

  // Preferences form state
  const [prefLang, setPrefLang] = useState<Language>(preferences.language);
  const [prefTheme, setPrefTheme] = useState<ThemeMode>(preferences.theme);
  const [prefCountry, setPrefCountry] = useState<string>(
    preferences.defaultTvCountry
  );
  const [prefTz, setPrefTz] = useState<string>(preferences.timezone);
  const [prefInterval, setPrefInterval] = useState<number>(
    preferences.syncIntervalHours
  );
  const [savingPrefs, setSavingPrefs] = useState(false);
  const [prefsSaved, setPrefsSaved] = useState(false);

  const handleRemove = async (
    entityType: "race" | "rider" | "team",
    entitySlug: string
  ) => {
    setItems((prev) =>
      prev.filter(
        (i) => !(i.entityType === entityType && i.entitySlug === entitySlug)
      )
    );
    await removeWatchlist(entityType, entitySlug);
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPrefs(true);
    setPrefsSaved(false);
    try {
      await updatePreferences({
        language: prefLang,
        theme: prefTheme,
        defaultTvCountry: prefCountry,
        timezone: prefTz,
        syncIntervalHours: prefInterval,
      });
      setPrefsSaved(true);
      window.setTimeout(() => setPrefsSaved(false), 3000);
    } finally {
      setSavingPrefs(false);
    }
  };

  const races = items.filter((i) => i.entityType === "race");
  const riders = items.filter((i) => i.entityType === "rider");
  const teams = items.filter((i) => i.entityType === "team");

  const aggregatedUpcoming = useMemo(() => {
    const map = new Map<number, RaceDto>();
    for (const item of items) {
      for (const r of item.upcomingRaces) {
        map.set(r.id, r);
      }
    }
    return Array.from(map.values()).sort((a, b) =>
      a.startDate.localeCompare(b.startDate)
    );
  }, [items]);

  const aggregatedResults = useMemo(() => {
    const map = new Map<number, RiderResultWithRaceDto>();
    for (const item of items) {
      for (const res of item.recentResults) {
        map.set(res.id, res);
      }
    }
    return Array.from(map.values())
      .sort((a, b) => b.raceDate.localeCompare(a.raceDate))
      .slice(0, 15);
  }, [items]);

  const tzOptions = useMemo(() => {
    const set = new Set<string>(COMMON_TIMEZONES);
    if (browserTimezone) set.add(browserTimezone);
    if (prefTz) set.add(prefTz);
    return Array.from(set);
  }, [browserTimezone, prefTz]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Star className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("watchlist.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("watchlist.subtitle")}
          </p>
        </div>
        <span className="font-mono text-xs text-ink-muted tnum">
          {items.length} {t("watchlist.pinned")}
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_340px]">
        {/* Left: Watchlist Entities + Upcoming + Latest Results */}
        <div className="min-w-0 space-y-4">
          {items.length === 0 ? (
            <div className="rounded-md border border-dashed border-line-strong bg-surface p-8 text-center">
              <Star className="mx-auto h-7 w-7 text-ink-muted" />
              <h2 className="mt-2 text-sm font-semibold text-ink">
                {t("watchlist.emptyTitle")}
              </h2>
              <p className="mx-auto mt-1 max-w-md text-xs text-ink-secondary">
                {t("watchlist.emptyDescription")}
              </p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">
                <Link
                  href="/calendar"
                  className="rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright"
                >
                  {t("nav.calendar")}
                </Link>
                <Link
                  href="/riders"
                  className="rounded border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover"
                >
                  {t("nav.riders")}
                </Link>
                <Link
                  href="/teams"
                  className="rounded border border-line bg-surface-subtle px-3 py-1.5 text-xs font-medium text-ink hover:bg-surface-hover"
                >
                  {t("nav.teams")}
                </Link>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
              {/* Pinned Races */}
              <section className="overflow-hidden rounded-md border border-line bg-surface">
                <div className="border-b border-line bg-surface-subtle/60 px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink">
                  {t("watchlist.pinnedRaces")} ({races.length})
                </div>
                {races.length === 0 ? (
                  <p className="p-3 text-xs text-ink-muted">
                    {t("common.none")}
                  </p>
                ) : (
                  <ul className="divide-y divide-line text-xs">
                    {races.map((item) => (
                      <li
                        key={item.entitySlug}
                        className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/races/${item.entitySlug}`}
                            className="block truncate font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {item.entityName}
                          </Link>
                          {item.race ? (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                              <UciClassBadge uciClass={item.race.uciClass} />
                              <span className="font-mono tnum">
                                {formatDate(item.race.startDate, lang, {
                                  includeYear: false,
                                })}
                              </span>
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemove("race", item.entitySlug)
                          }
                          aria-label={`${t("watchlist.remove")} ${item.entityName}`}
                          className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Pinned Riders */}
              <section className="overflow-hidden rounded-md border border-line bg-surface">
                <div className="border-b border-line bg-surface-subtle/60 px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink">
                  {t("watchlist.pinnedRiders")} ({riders.length})
                </div>
                {riders.length === 0 ? (
                  <p className="p-3 text-xs text-ink-muted">
                    {t("common.none")}
                  </p>
                ) : (
                  <ul className="divide-y divide-line text-xs">
                    {riders.map((item) => (
                      <li
                        key={item.entitySlug}
                        className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/riders/${item.entitySlug}`}
                            className="block truncate font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {item.entityName}
                          </Link>
                          {item.rider ? (
                            <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-ink-muted">
                              <CountryBadge
                                code={item.rider.nationality}
                                compact
                              />
                              <span className="truncate">
                                {item.rider.teamName || "—"}
                              </span>
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemove("rider", item.entitySlug)
                          }
                          aria-label={`${t("watchlist.remove")} ${item.entityName}`}
                          className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>

              {/* Pinned Teams */}
              <section className="overflow-hidden rounded-md border border-line bg-surface">
                <div className="border-b border-line bg-surface-subtle/60 px-3 py-2 text-xs font-bold uppercase tracking-wider text-ink">
                  {t("watchlist.pinnedTeams")} ({teams.length})
                </div>
                {teams.length === 0 ? (
                  <p className="p-3 text-xs text-ink-muted">
                    {t("common.none")}
                  </p>
                ) : (
                  <ul className="divide-y divide-line text-xs">
                    {teams.map((item) => (
                      <li
                        key={item.entitySlug}
                        className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-surface-hover"
                      >
                        <div className="min-w-0">
                          <Link
                            href={`/teams/${item.entitySlug}`}
                            className="block truncate font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {item.entityName}
                          </Link>
                          {item.team?.category ? (
                            <div className="mt-0.5">
                              <UciClassBadge uciClass={item.team.category} />
                            </div>
                          ) : null}
                        </div>
                        <button
                          type="button"
                          onClick={() =>
                            void handleRemove("team", item.entitySlug)
                          }
                          aria-label={`${t("watchlist.remove")} ${item.entityName}`}
                          className="rounded p-1 text-ink-muted hover:bg-surface-subtle hover:text-red-600 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </section>
            </div>
          )}

          {/* Upcoming Calendar for Watched Entities */}
          {aggregatedUpcoming.length > 0 ? (
            <section className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
                <Calendar className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  {t("watchlist.upcomingForWatchlist")} (
                  {aggregatedUpcoming.length})
                </h2>
              </div>
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[100px]">{t("common.date")}</th>
                      <th>{t("common.race")}</th>
                      <th className="w-[62px]">{t("common.country")}</th>
                      <th className="w-[70px]">UCI</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregatedUpcoming.map((r) => (
                      <tr key={r.id}>
                        <td className="font-mono text-xs text-ink-secondary whitespace-nowrap tnum">
                          {formatDate(r.startDate, lang, { includeYear: true })}
                        </td>
                        <td>
                          <Link
                            href={`/races/${r.slug}`}
                            className="font-semibold text-ink hover:text-accent hover:underline"
                          >
                            {r.name}
                          </Link>
                        </td>
                        <td>
                          <CountryBadge code={r.countryCode} compact />
                        </td>
                        <td>
                          <UciClassBadge uciClass={r.uciClass} />
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}

          {/* Latest Results for Watched Riders & Teams */}
          {aggregatedResults.length > 0 ? (
            <section className="overflow-hidden rounded-md border border-line bg-surface">
              <div className="flex items-center gap-1.5 border-b border-line bg-surface-subtle/60 px-3 py-2">
                <Trophy className="h-3.5 w-3.5 text-accent" />
                <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                  {t("watchlist.recentForWatchlist")}
                </h2>
              </div>
              <div className="ucs-scroll">
                <table className="ucs-table">
                  <thead>
                    <tr>
                      <th className="w-[88px]">{t("common.date")}</th>
                      <th className="w-[50px]">{t("common.rank")}</th>
                      <th>{t("common.rider")}</th>
                      <th>{t("common.race")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {aggregatedResults.map((res) => (
                      <tr key={res.id}>
                        <td className="font-mono text-xs text-ink-secondary tnum">
                          {formatDate(res.raceDate, lang, {
                            includeYear: false,
                          })}
                        </td>
                        <td className="font-mono text-xs font-bold text-ink tnum">
                          #{res.rankLabel ?? res.rank ?? "—"}
                        </td>
                        <td>
                          {res.riderSlug ? (
                            <Link
                              href={`/riders/${res.riderSlug}`}
                              className="font-semibold text-ink hover:text-accent hover:underline"
                            >
                              {res.riderName}
                            </Link>
                          ) : (
                            res.riderName
                          )}
                        </td>
                        <td>
                          <Link
                            href={`/races/${res.raceSlug}`}
                            className="text-ink-secondary hover:text-accent hover:underline"
                          >
                            {res.raceName}
                          </Link>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : null}
        </div>

        {/* Right Sidebar: Preferences Card */}
        <aside>
          <section className="rounded-md border border-line bg-surface p-4">
            <div className="mb-3 flex items-center gap-1.5 border-b border-line pb-2">
              <Settings className="h-4 w-4 text-accent" />
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                {t("sync.preferencesTitle")}
              </h2>
            </div>

            <form onSubmit={handleSavePrefs} className="space-y-3 text-xs">
              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  {t("sync.defaultTvCountry")}
                </span>
                <select
                  id="pref-tv-country"
                  value={prefCountry}
                  onChange={(e) => setPrefCountry(e.target.value)}
                  className="w-full rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
                >
                  {POPULAR_TV_COUNTRIES.map((code) => (
                    <option key={code} value={code}>
                      {code} —{" "}
                      {COUNTRIES[code]
                        ? lang === "en"
                          ? COUNTRIES[code].nameEn
                          : COUNTRIES[code].nameDe
                        : code}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  {t("sync.defaultLanguage")}
                </span>
                <select
                  id="pref-language"
                  value={prefLang}
                  onChange={(e) => setPrefLang(e.target.value as Language)}
                  className="w-full rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="de">{t("nav.languageDe")}</option>
                  <option value="en">{t("nav.languageEn")}</option>
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  {t("sync.defaultTheme")}
                </span>
                <select
                  id="pref-theme"
                  value={prefTheme}
                  onChange={(e) => setPrefTheme(e.target.value as ThemeMode)}
                  className="w-full rounded border border-line bg-surface-subtle px-2.5 py-1.5 text-xs text-ink"
                >
                  <option value="system">{t("nav.themeSystem")}</option>
                  <option value="light">{t("nav.themeLight")}</option>
                  <option value="dark">{t("nav.themeDark")}</option>
                </select>
              </label>

              <label className="block">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-ink-secondary">
                    {t("sync.timezone")}
                  </span>
                  {browserTimezone && browserTimezone !== prefTz ? (
                    <button
                      type="button"
                      onClick={() => setPrefTz(browserTimezone)}
                      className="text-[10.5px] font-medium text-accent hover:underline cursor-pointer"
                    >
                      {browserTimezone}
                    </button>
                  ) : null}
                </div>
                <select
                  id="pref-timezone"
                  value={prefTz}
                  onChange={(e) => setPrefTz(e.target.value)}
                  className="w-full rounded border border-line bg-surface-subtle px-2.5 py-1.5 font-mono text-xs text-ink"
                >
                  {tzOptions.map((tz) => (
                    <option key={tz} value={tz}>
                      {tz}
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="mb-1 block text-[11px] font-semibold text-ink-secondary">
                  {t("sync.syncIntervalHours")}
                </span>
                <input
                  id="pref-sync-interval"
                  type="number"
                  min={1}
                  max={168}
                  value={prefInterval}
                  onChange={(e) =>
                    setPrefInterval(Math.max(1, Number(e.target.value) || 6))
                  }
                  className="w-full rounded border border-line bg-surface-subtle px-2.5 py-1.5 font-mono text-xs text-ink tnum"
                />
              </label>

              <button
                type="submit"
                id="pref-save-btn"
                disabled={savingPrefs}
                className="flex w-full items-center justify-center gap-1.5 rounded bg-accent px-3 py-2 text-xs font-semibold text-white hover:bg-accent-bright disabled:opacity-60 cursor-pointer"
              >
                {prefsSaved ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    {t("sync.preferencesSaved")}
                  </>
                ) : savingPrefs ? (
                  t("common.loading")
                ) : (
                  t("sync.savePreferences")
                )}
              </button>
            </form>

            <p className="mt-3 border-t border-line pt-2 text-[11px] text-ink-muted">
              {t("watchlist.serverSyncedHint")}
            </p>
          </section>
        </aside>
      </div>
    </div>
  );
}
