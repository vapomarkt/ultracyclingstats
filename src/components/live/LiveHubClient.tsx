"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Clock,
  ExternalLink,
  Radio,
  RefreshCw,
  Trophy,
  Tv,
} from "lucide-react";
import {
  formatCountdown,
  formatDate,
  formatDateTime,
  formatDistance,
  formatGapSeconds,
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
import type { LiveEventDto, LiveHubDataDto } from "@/lib/types";

interface LiveHubClientProps {
  initialData: LiveHubDataDto;
}

const DEFAULT_OFFICIAL_TRACKERS = [
  { label: "UCI Live", url: "https://www.uci.org/calendar/all/2jguGjgRtPMMPtbNRoYIEf" },
  { label: "ChronoRace", url: "https://www.chronorace.be/" },
  { label: "Tissot Timing", url: "https://www.tissottiming.com/" },
  { label: "Domestique Live", url: "https://www.domestiquecycling.com/en/live/" },
  { label: "Radsport-News Ticker", url: "https://www.radsport-news.com/live/live.php" },
] as const;

function LiveEventCard({
  event,
  today,
  nowMs,
}: {
  event: LiveEventDto;
  today: string;
  nowMs: number;
}) {
  const { lang, timezone, defaultTvCountry, t } = useApp();
  const countdown = formatCountdown(event.startTimeUtc, lang, nowMs);
  const isEventToday = event.date === today;
  const isLive = event.status === "live" && isEventToday;
  const isUpcomingToday = event.status === "upcoming_today" && isEventToday;
  const isFinished =
    event.status === "finished_today" ||
    event.status === "recent" ||
    event.podium.length > 0 ||
    !isEventToday;

  const countryBroadcasts = (event.broadcasts ?? []).filter(
    (b) =>
      b.countryCode.toUpperCase() === defaultTvCountry.toUpperCase() ||
      b.countryCode.toUpperCase() === "INT"
  );
  const displayBroadcasts =
    countryBroadcasts.length > 0
      ? countryBroadcasts
      : (event.broadcasts ?? []);

  return (
    <article className="overflow-hidden rounded-md border border-line bg-surface">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
        <div className="flex flex-wrap items-center gap-1.5">
          {isLive ? (
            <RaceStatusBadge status="live" />
          ) : isUpcomingToday ? (
            <RaceStatusBadge status="upcoming" isToday />
          ) : (
            <RaceStatusBadge status="finished" />
          )}
          <UciClassBadge uciClass={event.uciClass} />
          <DisciplineBadge discipline={event.discipline} compact />
          <GenderAgeBadge gender={event.gender} compact />
        </div>

        <div className="flex items-center gap-2 font-mono text-[11px] text-ink-secondary tnum">
          {isEventToday && event.startTimeUtc ? (
            <span className="inline-flex items-center gap-1">
              <Clock className="h-3 w-3 text-ink-muted" />
              {formatTime(event.startTimeUtc, timezone, lang)}
              {!isLive && !isFinished && !countdown.isPast ? (
                <span className="font-semibold text-accent">
                  ({countdown.label})
                </span>
              ) : null}
            </span>
          ) : (
            <span>{formatDate(event.date, lang, { includeYear: true })}</span>
          )}
        </div>
      </div>

      <div className="space-y-3 p-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <div>
            {event.raceSlug ? (
              <Link
                href={`/races/${event.raceSlug}`}
                prefetch={false}
                className="text-sm font-bold text-ink hover:text-accent hover:underline"
              >
                {event.raceName}
              </Link>
            ) : (
              <h3 className="text-sm font-bold text-ink">{event.raceName}</h3>
            )}
            {event.stageName || event.routeSummary ? (
              <p className="text-xs text-ink-secondary">
                {event.stageName}
                {event.stageName && event.routeSummary ? " · " : ""}
                {event.routeSummary}
              </p>
            ) : null}
          </div>

          <div className="flex items-center gap-2 font-mono text-xs text-ink-secondary tnum">
            {event.distanceKm ? (
              <span>{formatDistance(event.distanceKm, lang)}</span>
            ) : null}
            {!isFinished && event.kmRemaining !== null ? (
              <span className="rounded bg-accent-soft px-1.5 py-0.5 font-semibold text-accent-ink dark:text-amber-300">
                {t("live.kmRemaining", { km: Math.round(event.kmRemaining) })}
              </span>
            ) : null}
          </div>
        </div>

        {/* Progress Bar (only shown on active non-finished races without podium) */}
        {!isFinished && event.progressPct !== null ? (
          <div>
            <div className="mb-1 flex justify-between font-mono text-[10.5px] text-ink-muted tnum">
              <span>{t("live.progress")}</span>
              <span>{Math.min(100, Math.max(0, Math.round(event.progressPct)))}%</span>
            </div>
            <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-subtle">
              <div
                className="h-full rounded-full bg-accent transition-all"
                style={{
                  width: `${Math.min(100, Math.max(2, event.progressPct))}%`,
                }}
              />
            </div>
          </div>
        ) : null}

        {/* Official Tracker Links */}
        {event.trackerLinks.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5">
            {event.trackerLinks.map((lnk, i) => (
              <a
                key={`${lnk.url}-${i}`}
                href={lnk.url}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2 py-1 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
              >
                <span>{lnk.label}</span>
                <ExternalLink className="h-2.5 w-2.5 opacity-65" />
              </a>
            ))}
          </div>
        ) : null}

        {/* TV Broadcast Pills */}
        {displayBroadcasts.length > 0 ? (
          <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2">
            <Tv className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
            {displayBroadcasts.slice(0, 4).map((b) => (
              <TvBroadcastBadge key={b.id} broadcast={b} compact />
            ))}
          </div>
        ) : null}

        {/* Podium (when finished) */}
        {event.podium.length > 0 ? (
          <div className="rounded border border-line bg-surface-subtle/60 p-2 text-xs">
            <div className="mb-1 flex items-center gap-1 text-[10.5px] font-bold uppercase tracking-wide text-ink-muted">
              <Trophy className="h-3 w-3 text-amber-500" />
              {t("live.podium")}
            </div>
            <ol className="space-y-1">
              {event.podium.slice(0, 3).map((p) => (
                <li
                  key={p.rank}
                  className="flex items-center justify-between gap-2"
                >
                  <div className="flex items-center gap-1.5">
                    <span className="w-4 font-mono font-bold text-ink-muted tnum">
                      {p.rank}.
                    </span>
                    <CountryBadge code={p.riderNationality} compact />
                    {p.riderSlug ? (
                      <Link
                        href={`/riders/${p.riderSlug}`}
                        prefetch={false}
                        className="font-semibold text-ink hover:text-accent hover:underline"
                      >
                        {p.riderName}
                      </Link>
                    ) : (
                      <span className="font-semibold text-ink">
                        {p.riderName}
                      </span>
                    )}
                    {p.teamName ? (
                      <span className="text-[11px] text-ink-muted">
                        ({p.teamName})
                      </span>
                    ) : null}
                  </div>
                  <span className="font-mono text-[11px] text-ink-secondary tnum">
                    {p.timeText ??
                      (p.gapSeconds !== null && p.gapSeconds !== undefined
                        ? formatGapSeconds(p.gapSeconds)
                        : "")}
                  </span>
                </li>
              ))}
            </ol>
          </div>
        ) : null}

        {/* Live Ticker Updates */}
        {event.liveUpdates.length > 0 ? (
          <div className="border-t border-line pt-2">
            <div className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wider text-ink-muted">
              {t("live.liveTicker")}
            </div>
            <ul className="max-h-40 space-y-1.5 overflow-y-auto pr-1 text-xs">
              {event.liveUpdates.slice(0, 8).map((u, idx) => (
                <li
                  key={idx}
                  className="flex items-start gap-2 rounded bg-surface-subtle/60 px-2 py-1"
                >
                  <span className="shrink-0 font-mono text-[11px] font-semibold text-accent tnum">
                    {u.kmRemaining !== null && u.kmRemaining !== undefined
                      ? `${u.kmRemaining} km`
                      : u.timeLabel ||
                        (u.timeUtc
                          ? formatTime(u.timeUtc, timezone, lang)
                          : "•")}
                  </span>
                  <span className="text-ink">{u.text}</span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
      </div>
    </article>
  );
}

export function LiveHubClient({ initialData }: LiveHubClientProps) {
  const { lang, timezone, setLiveCount, t } = useApp();

  const [data, setData] = useState<LiveHubDataDto>(initialData);
  const [autoRefresh, setAutoRefresh] = useState<boolean>(false);
  const [refreshing, setRefreshing] = useState<boolean>(false);
  const [nowMs, setNowMs] = useState<number>(() => Date.now());

  const fetchLive = useCallback(async () => {
    setRefreshing(true);
    try {
      const res = await fetch("/api/live", { cache: "no-store" });
      if (res.ok) {
        const json = (await res.json()) as LiveHubDataDto;
        setData(json);
        setLiveCount(json.counts.live);
      }
    } catch {
      // Keep existing state
    } finally {
      setRefreshing(false);
    }
  }, [setLiveCount]);

  useEffect(() => {
    setLiveCount(data.counts.live);
  }, [data.counts.live, setLiveCount]);

  useEffect(() => {
    const tick = window.setInterval(() => setNowMs(Date.now()), 30_000);
    return () => window.clearInterval(tick);
  }, []);

  useEffect(() => {
    if (!autoRefresh) return;
    const id = window.setInterval(() => {
      void fetchLive();
    }, 60_000);
    return () => window.clearInterval(id);
  }, [autoRefresh, fetchLive]);

  const activeEvents = [...data.liveNow, ...data.startingToday];
  const finishedOrRecent = [...data.finishedToday, ...data.recentEvents];

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Radio
              className="h-5 w-5 text-red-600 dark:text-red-400"
              aria-hidden="true"
            />
            {t("live.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("live.subtitle")} ·{" "}
            <span className="font-mono text-[11px] tnum">
              {formatDateTime(data.updatedAt, timezone, lang)}
            </span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <label
            htmlFor="live-autorefresh-toggle"
            className="inline-flex items-center gap-1.5 rounded border border-line bg-surface px-2.5 py-1.5 text-xs text-ink cursor-pointer select-none"
          >
            <input
              id="live-autorefresh-toggle"
              type="checkbox"
              checked={autoRefresh}
              onChange={(e) => setAutoRefresh(e.target.checked)}
              className="accent-amber-600"
            />
            <span>{t("live.autoRefresh")} (60s)</span>
          </label>

          <button
            type="button"
            id="live-refresh-btn"
            onClick={() => void fetchLive()}
            disabled={refreshing}
            className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`}
            />
            {t("live.refreshNow")}
          </button>
        </div>
      </div>

      {/* Official External Trackers Quick Strip */}
      <section className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-line bg-surface px-3 py-2 text-xs">
        <span className="font-bold uppercase tracking-wider text-[11px] text-ink-secondary">
          {t("live.officialTrackers")}:
        </span>
        <div className="flex flex-wrap items-center gap-1.5">
          {DEFAULT_OFFICIAL_TRACKERS.map((tr) => (
            <a
              key={tr.label}
              href={tr.url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2 py-1 text-[11px] font-medium text-ink hover:border-accent hover:text-accent"
            >
              <span>{tr.label}</span>
              <ExternalLink className="h-2.5 w-2.5 opacity-65" />
            </a>
          ))}
        </div>
      </section>

      {/* Active & Starting Today Live Events */}
      <section className="space-y-3">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
          {t("live.liveNow")} & {t("live.startingToday")} ({activeEvents.length})
        </h2>

        {activeEvents.length === 0 ? (
          <EmptyState
            title={t("live.noLiveNow")}
            description={
              lang === "en"
                ? "When road or cyclocross races are underway today, live trackers, countdowns, and ticker feeds appear here."
                : "Sobald heute Straßen- oder Cyclocross-Rennen laufen, erscheinen hier Live-Status, Countdowns, Ticker und offizielle Zeitnahme-Links."
            }
            showSyncCta
            compact
          />
        ) : (
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {activeEvents.map((ev) => (
              <LiveEventCard
                key={ev.id}
                event={ev}
                today={data.today}
                nowMs={nowMs}
              />
            ))}
          </div>
        )}
      </section>

      {/* Today's Scheduled Races */}
      <section className="overflow-hidden rounded-md border border-line bg-surface">
        <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            {t("live.todaySchedule")} ({data.todayRaces.length})
          </h2>
          <span className="font-mono text-[11px] text-ink-muted tnum">
            {formatDate(data.today, lang, { includeWeekday: true })}
          </span>
        </div>

        {data.todayRaces.length === 0 ? (
          <p className="p-4 text-xs text-ink-muted">{t("live.noTodayRaces")}</p>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[92px]">{t("common.status")}</th>
                  <th>{t("common.race")}</th>
                  <th className="w-[62px]">{t("common.country")}</th>
                  <th className="w-[70px]">UCI</th>
                  <th className="w-[90px]">{t("common.time")}</th>
                  <th>{t("live.watchTv")}</th>
                </tr>
              </thead>
              <tbody>
                {data.todayRaces.map((r) => {
                  const tv =
                    r.countryBroadcasts.length > 0
                      ? r.countryBroadcasts
                      : r.broadcasts;
                  return (
                    <tr key={r.id}>
                      <td>
                        <RaceStatusBadge status={r.status} isToday />
                      </td>
                      <td>
                        <Link
                          href={`/races/${r.slug}`}
                          prefetch={false}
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
                      <td className="font-mono text-xs text-ink-secondary tnum">
                        {r.startTimeUtc
                          ? formatTime(r.startTimeUtc, timezone, lang)
                          : "—"}
                      </td>
                      <td>
                        {tv.length > 0 ? (
                          <div className="flex flex-wrap gap-1">
                            {tv.slice(0, 3).map((b) => (
                              <TvBroadcastBadge key={b.id} broadcast={b} compact />
                            ))}
                          </div>
                        ) : (
                          <span className="text-xs text-ink-muted">—</span>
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

      {/* Recently Finished / Podium Cards */}
      {finishedOrRecent.length > 0 ? (
        <section className="space-y-3">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            {t("live.finishedToday")} & {t("live.recentEvents")} (
            {finishedOrRecent.length})
          </h2>
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
            {finishedOrRecent.slice(0, 8).map((ev) => (
              <LiveEventCard
                key={ev.id}
                event={ev}
                today={data.today}
                nowMs={nowMs}
              />
            ))}
          </div>
        </section>
      ) : null}

      {/* Tomorrow Schedule */}
      {data.tomorrowRaces.length > 0 ? (
        <section className="overflow-hidden rounded-md border border-line bg-surface">
          <div className="flex items-center justify-between border-b border-line bg-surface-subtle/60 px-3 py-2">
            <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
              {t("live.upcomingTomorrow")} ({data.tomorrowRaces.length})
            </h2>
            <span className="font-mono text-[11px] text-ink-muted tnum">
              {formatDate(data.tomorrow, lang, { includeWeekday: true })}
            </span>
          </div>
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th>{t("common.race")}</th>
                  <th className="w-[62px]">{t("common.country")}</th>
                  <th className="w-[70px]">UCI</th>
                  <th className="w-[105px]">{t("calendar.discipline")}</th>
                  <th>{t("live.watchTv")}</th>
                </tr>
              </thead>
              <tbody>
                {data.tomorrowRaces.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <Link
                        href={`/races/${r.slug}`}
                        prefetch={false}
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
                    <td>
                      <div className="flex items-center gap-1">
                        <DisciplineBadge discipline={r.discipline} compact />
                        <GenderAgeBadge gender={r.gender} compact />
                      </div>
                    </td>
                    <td>
                      {r.broadcasts.length > 0 ? (
                        <div className="flex flex-wrap gap-1">
                          {r.broadcasts.slice(0, 2).map((b) => (
                            <TvBroadcastBadge key={b.id} broadcast={b} compact />
                          ))}
                        </div>
                      ) : (
                        <span className="text-xs text-ink-muted">—</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      ) : null}
    </div>
  );
}
