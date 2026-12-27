"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Database,
  Pencil,
  Plus,
  RefreshCw,
  Trash2,
  Tv,
} from "lucide-react";
import {
  formatDate,
  formatDateTime,
  formatDurationMs,
  formatNumber,
  formatRelativeTime,
  formatTime,
} from "@/lib/format";
import { useApp } from "@/components/providers/AppContext";
import { CountryBadge } from "@/components/ui/CountryBadge";
import { AccessTypePill } from "@/components/ui/TvBroadcastBadge";
import { TvBroadcastModal } from "@/components/tv/TvBroadcastModal";
import type {
  SourceHealthSummary,
  SyncRunStatus,
  SyncStatusDto,
  TvBroadcastDto,
  TvBroadcastWithRaceDto,
} from "@/lib/types";

interface SyncClientProps {
  initialStatus: SyncStatusDto;
  initialManualBroadcasts: TvBroadcastWithRaceDto[];
  raceOptions: Array<{ id: number; name: string; startDate: string }>;
}

const KNOWN_SOURCES: ReadonlyArray<{
  key: string;
  label: string;
  descDe: string;
  descEn: string;
}> = [
  {
    key: "domestique",
    label: "Domestique Cycling",
    descDe: "Straßen-Kalender, Ergebnisse, Startlisten, Favoriten & Live-Ticker",
    descEn: "Road calendar, results, startlists, favorites & live blog",
  },
  {
    key: "cyclocross24",
    label: "Cyclocross24",
    descDe: "Cyclocross-Kalender, Ergebnisse, Fahrer, Teams & Weltcup-Standings",
    descEn: "Cyclocross calendar, results, riders, teams & World Cup standings",
  },
  {
    key: "firstcycling",
    label: "FirstCycling",
    descDe: "Etappenprofile, historische Siegerlisten, Fahrer-Palmarès & Kader",
    descEn: "Stage profiles, historical winners, rider palmarès & team rosters",
  },
  {
    key: "uci",
    label: "UCI Official",
    descDe: "Offizielle UCI-Weltranglisten (Straße & Cyclocross, M/W, Einzel/Team/Nation)",
    descEn: "Official UCI World Rankings (Road & Cyclocross, M/W, Ind/Team/Nation)",
  },
  {
    key: "radsport-news",
    label: "Radsport-News & TV",
    descDe: "DACH/Internationale TV-Sendezeiten, Free-TV-Hinweise & Rennkalender",
    descEn: "DACH & international TV broadcast times, Free-TV listings & live tickers",
  },
];

const SYNC_SCOPES = [
  "full",
  "calendar",
  "results",
  "rankings",
  "tv",
  "live",
] as const;

function StatusBadge({ status }: { status: SyncRunStatus | "never" }) {
  const { lang, t } = useApp();
  if (status === "success") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-emerald-600/35 bg-emerald-600/12 px-1.5 py-0.5 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300 whitespace-nowrap">
        <CheckCircle2 className="h-3 w-3" />
        {lang === "en" ? "Success" : "Erfolgreich"}
      </span>
    );
  }
  if (status === "partial") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-amber-600/35 bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-semibold text-amber-800 dark:text-amber-300">
        <AlertCircle className="h-3 w-3" />
        {t("sync.statusPartial")}
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-red-600/35 bg-red-600/12 px-1.5 py-0.5 text-[10px] font-semibold text-red-700 dark:text-red-300">
        <AlertCircle className="h-3 w-3" />
        {t("sync.statusError")}
      </span>
    );
  }
  if (status === "running") {
    return (
      <span className="inline-flex items-center gap-1 rounded border border-sky-600/35 bg-sky-600/12 px-1.5 py-0.5 text-[10px] font-semibold text-sky-700 dark:text-sky-300">
        <RefreshCw className="h-3 w-3 animate-spin" />
        {t("sync.statusRunning")}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-1.5 py-0.5 text-[10px] font-medium text-ink-muted">
      <Clock className="h-3 w-3" />
      {t("sync.statusNever")}
    </span>
  );
}

export function SyncClient({
  initialStatus,
  initialManualBroadcasts,
  raceOptions,
}: SyncClientProps) {
  const { lang, timezone, t } = useApp();

  const [status, setStatus] = useState<SyncStatusDto>(initialStatus);
  const [manualBroadcasts, setManualBroadcasts] = useState<
    TvBroadcastWithRaceDto[]
  >(initialManualBroadcasts);
  const [triggeringKey, setTriggeringKey] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{
    type: "info" | "error";
    text: string;
  } | null>(null);
  const [expandedErrors, setExpandedErrors] = useState<Record<string, boolean>>(
    {}
  );

  const [tvModalOpen, setTvModalOpen] = useState(false);
  const [editingBroadcast, setEditingBroadcast] =
    useState<TvBroadcastDto | null>(null);

  const fetchStatus = useCallback(async () => {
    try {
      const res = await fetch("/api/sync/status", { cache: "no-store" });
      if (res.ok) {
        setStatus((await res.json()) as SyncStatusDto);
      }
    } catch {
      // Ignore transient poll error
    }
  }, []);

  const fetchManualBroadcasts = useCallback(async () => {
    try {
      const res = await fetch("/api/tv?includePast=true&limit=250", {
        cache: "no-store",
      });
      if (res.ok) {
        const json = (await res.json()) as {
          items?: TvBroadcastWithRaceDto[];
        };
        setManualBroadcasts((json.items ?? []).filter((b) => b.isManual));
      }
    } catch {
      // Ignore error
    }
  }, []);

  // Poll sync status while running
  useEffect(() => {
    if (!status.isRunning && !triggeringKey) return;
    const id = window.setInterval(() => {
      void fetchStatus();
    }, 3000);
    return () => window.clearInterval(id);
  }, [status.isRunning, triggeringKey, fetchStatus]);

  const triggerSync = async (opts: { scope: string; sourceKey?: string }) => {
    const key = opts.sourceKey ? `src:${opts.sourceKey}` : `scope:${opts.scope}`;
    setTriggeringKey(key);
    setFeedback(null);
    try {
      const res = await fetch("/api/sync/trigger", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          scope: opts.scope,
          ...(opts.sourceKey
            ? { sourceKey: opts.sourceKey, source: opts.sourceKey }
            : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        error?: string;
        message?: string;
      } | null;

      if (!res.ok) {
        setFeedback({
          type: "error",
          text: json?.error || t("errors.syncFailed"),
        });
      } else {
        setFeedback({
          type: "info",
          text:
            json?.message ||
            (lang === "en"
              ? "Sync completed."
              : "Synchronisation abgeschlossen."),
        });
      }
      await fetchStatus();
    } catch {
      setFeedback({ type: "error", text: t("errors.networkError") });
    } finally {
      setTriggeringKey(null);
    }
  };

  const handleDeleteManualTv = async (id: number) => {
    try {
      const res = await fetch(`/api/tv/${id}`, { method: "DELETE" });
      if (res.ok) {
        setManualBroadcasts((prev) => prev.filter((b) => b.id !== id));
        void fetchStatus();
      }
    } catch {
      // Ignore
    }
  };

  // Merge all 5 known sources with any dynamic sources returned by DB
  const mergedSources = useMemo(() => {
    const byKey = new Map<string, SourceHealthSummary>();
    for (const s of status.sources) {
      byKey.set(s.sourceKey, s);
    }

    const cards = KNOWN_SOURCES.map((meta) => {
      const existing = byKey.get(meta.key);
      return {
        meta,
        summary: existing ?? {
          sourceKey: meta.key,
          lastStatus: "never" as const,
          lastRunAt: null,
          lastSuccessAt: null,
          lastDurationMs: null,
          lastRecordsProcessed: 0,
          lastRecordsUpserted: 0,
          totalRuns: 0,
          errorCount: 0,
          lastErrorMessage: null,
        },
      };
    });

    // Include any extra source keys present in DB (with friendly titles for known internal keys)
    for (const s of status.sources) {
      if (!KNOWN_SOURCES.some((k) => k.key === s.sourceKey)) {
        const isOnDemand = s.sourceKey === "on_demand";
        cards.push({
          meta: {
            key: s.sourceKey,
            label: isOnDemand
              ? lang === "en"
                ? "On-Demand (Details & History)"
                : "On-Demand (Details & Historie)"
              : s.sourceKey,
            descDe: isOnDemand
              ? "Bedarfsabruf für Renn-Etappen, Startlisten, Historie & Fahrer-Palmarès"
              : "Datenquelle",
            descEn: isOnDemand
              ? "On-demand hydration for race stages, startlists, history & rider palmarès"
              : "Data source",
          },
          summary: s,
        });
      }
    }

    return cards;
  }, [status.sources, lang]);

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-3">
        <div>
          <h1 className="flex items-center gap-2 text-lg font-bold tracking-tight text-ink sm:text-xl">
            <Database className="h-5 w-5 text-accent" aria-hidden="true" />
            {t("sync.title")}
          </h1>
          <p className="mt-0.5 text-xs text-ink-secondary">
            {t("sync.subtitle")}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            id="sync-trigger-all"
            onClick={() => void triggerSync({ scope: "full" })}
            disabled={triggeringKey !== null || status.isRunning}
            className="inline-flex items-center gap-1.5 rounded bg-accent px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${
                triggeringKey === "scope:full" || status.isRunning
                  ? "animate-spin"
                  : ""
              }`}
            />
            {triggeringKey === "scope:full" || status.isRunning
              ? t("sync.syncing")
              : t("sync.triggerFullSync")}
          </button>
        </div>
      </div>

      {/* Feedback Banner */}
      {feedback ? (
        <div
          className={`rounded border px-3 py-2 text-xs ${
            feedback.type === "error"
              ? "border-red-600/35 bg-red-600/10 text-red-700 dark:text-red-300"
              : "border-emerald-600/35 bg-emerald-600/10 text-emerald-800 dark:text-emerald-300"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      {/* Database Counts Overview + Scope Sync Strip */}
      <section className="rounded-md border border-line bg-surface p-3 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            {t("sync.databaseOverview")}
          </h2>
          <span className="font-mono text-[11px] text-ink-muted tnum">
            {t("dashboard.lastSync")}:{" "}
            {status.lastSyncAt
              ? formatDateTime(status.lastSyncAt, timezone, lang)
              : t("dashboard.neverSynced")}
          </span>
        </div>

        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-8">
          {(
            [
              [t("common.races"), status.counts.races],
              [t("common.stages"), status.counts.stages],
              [t("common.riders"), status.counts.riders],
              [t("common.teams"), status.counts.teams],
              [t("dashboard.resultsInDb"), status.counts.raceResults],
              [t("dashboard.broadcastsInDb"), status.counts.tvBroadcasts],
              ["UCI Rankings", status.counts.uciRankings],
              [t("nav.watchlist"), status.counts.watchlistItems],
            ] as const
          ).map(([label, val]) => (
            <div
              key={label}
              className="rounded border border-line bg-surface-subtle px-2.5 py-2 text-center"
            >
              <div className="font-mono text-sm font-bold text-ink tnum">
                {formatNumber(val, lang)}
              </div>
              <div className="text-[10.5px] text-ink-muted truncate">
                {label}
              </div>
            </div>
          ))}
        </div>

        {/* Scope quick trigger buttons */}
        <div className="flex flex-wrap items-center gap-1.5 border-t border-line pt-2.5 text-xs">
          <span className="text-[11px] font-semibold text-ink-secondary mr-1">
            {t("sync.triggerScopeSync")}:
          </span>
          {SYNC_SCOPES.map((scope) => (
            <button
              key={scope}
              type="button"
              id={`sync-scope-${scope}`}
              disabled={triggeringKey !== null || status.isRunning}
              onClick={() => void triggerSync({ scope })}
              className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2.5 py-1 text-xs font-medium text-ink hover:border-accent hover:text-accent disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3 w-3 ${
                  triggeringKey === `scope:${scope}` ? "animate-spin" : ""
                }`}
              />
              {t(`sync.scopes.${scope}`)}
            </button>
          ))}
        </div>
      </section>

      {/* Per-Source Health Cards (All 5 Open Sources) */}
      <section className="space-y-2.5">
        <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
          {t("sync.sourcesHealth")} ({mergedSources.length})
        </h2>

        <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3">
          {mergedSources.map(({ meta, summary }) => {
            const isBusy = triggeringKey === `src:${meta.key}`;
            const isErrorExpanded = Boolean(expandedErrors[meta.key]);

            return (
              <div
                key={meta.key}
                className="flex h-full flex-col justify-between rounded-md border border-line bg-surface p-3 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-bold text-ink">{meta.label}</h3>
                    <p className="mt-0.5 text-[11px] text-ink-secondary">
                      {lang === "en" ? meta.descEn : meta.descDe}
                    </p>
                  </div>
                  <StatusBadge status={summary.lastStatus} />
                </div>

                <div className="mt-3 space-y-2">
                  <dl className="grid grid-cols-3 gap-2 rounded border border-line bg-surface-subtle p-2 text-[11px]">
                    <div>
                      <dt className="text-ink-muted">{t("sync.lastRun")}</dt>
                      <dd className="font-mono font-medium text-ink tnum">
                        {summary.lastRunAt
                          ? formatRelativeTime(summary.lastRunAt, lang)
                          : "—"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">{t("sync.duration")}</dt>
                      <dd className="font-mono font-medium text-ink tnum">
                        {formatDurationMs(summary.lastDurationMs)}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-ink-muted">
                        {t("sync.recordsUpserted")}
                      </dt>
                      <dd className="font-mono font-medium text-ink tnum">
                        {formatNumber(summary.lastRecordsUpserted, lang)}
                      </dd>
                    </div>
                  </dl>

                  {summary.lastErrorMessage ? (
                    <div className="rounded border border-red-600/30 bg-red-600/8 p-2">
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedErrors((prev) => ({
                            ...prev,
                            [meta.key]: !prev[meta.key],
                          }))
                        }
                        className="flex w-full items-center justify-between text-[11px] font-semibold text-red-700 dark:text-red-300 cursor-pointer"
                      >
                        <span>{t("sync.errorDetails")}</span>
                        {isErrorExpanded ? (
                          <ChevronUp className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronDown className="h-3.5 w-3.5" />
                        )}
                      </button>
                      {isErrorExpanded ? (
                        <pre className="mt-1.5 whitespace-pre-wrap break-words font-mono text-[10.5px] text-red-700 dark:text-red-300">
                          {summary.lastErrorMessage}
                        </pre>
                      ) : null}
                    </div>
                  ) : null}

                  <div className="flex items-center justify-between border-t border-line pt-2.5">
                  <span className="font-mono text-[10.5px] text-ink-muted">
                    key: {meta.key}
                  </span>
                  <button
                    type="button"
                    id={`sync-source-${meta.key}`}
                    disabled={triggeringKey !== null || status.isRunning}
                    onClick={() =>
                      void triggerSync({ scope: "full", sourceKey: meta.key })
                    }
                    className="inline-flex items-center gap-1 rounded border border-line bg-surface-subtle px-2.5 py-1 text-[11px] font-semibold text-ink hover:border-accent hover:text-accent disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isBusy ? "animate-spin" : ""}`}
                    />
                    {t("common.refresh")}
                  </button>
                </div>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Manual TV Overrides Management */}
      <section className="overflow-hidden rounded-md border border-line bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line bg-surface-subtle/60 px-3 py-2">
          <div className="flex items-center gap-2">
            <Tv className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
            <div>
              <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
                {lang === "en"
                  ? "Manage Manual TV Broadcasts"
                  : "Manuelle TV-Übertragungen verwalten"}{" "}
                ({manualBroadcasts.length})
              </h2>
              <p className="text-[11px] text-ink-muted">
                {t("tv.preservedOnSync")}
              </p>
            </div>
          </div>

          <button
            type="button"
            id="sync-add-tv-btn"
            onClick={() => {
              setEditingBroadcast(null);
              setTvModalOpen(true);
            }}
            className="inline-flex items-center gap-1.5 rounded bg-accent px-3 py-1.5 text-xs font-semibold text-white hover:bg-accent-bright cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t("tv.addManual")}
          </button>
        </div>

        {manualBroadcasts.length === 0 ? (
          <p className="p-4 text-xs text-ink-muted">
            {lang === "en"
              ? "No manual TV entries created yet. Add custom broadcaster times or free stream links for any race."
              : "Noch keine manuellen TV-Einträge vorhanden. Füge eigene Sendezeiten oder Free-TV-Streamlinks für beliebige Rennen hinzu."}
          </p>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[96px]">{t("common.date")}</th>
                  <th className="w-[105px]">{t("tv.broadcastTime")}</th>
                  <th className="w-[64px]">{t("common.country")}</th>
                  <th>{t("common.race")}</th>
                  <th>{t("tv.broadcaster")}</th>
                  <th className="w-[90px]">{t("tv.accessTypeFilter")}</th>
                  <th className="w-[82px] text-right">{t("common.edit")}</th>
                </tr>
              </thead>
              <tbody>
                {manualBroadcasts.map((b) => (
                  <tr key={b.id}>
                    <td className="font-mono text-xs text-ink-secondary tnum whitespace-nowrap">
                      {formatDate(b.date, lang, { includeYear: true })}
                    </td>
                    <td className="font-mono text-xs text-ink tnum whitespace-nowrap">
                      {b.startTimeUtc
                        ? formatTime(b.startTimeUtc, timezone, lang)
                        : "—"}
                      {b.endTimeUtc
                        ? `–${formatTime(b.endTimeUtc, timezone, lang)}`
                        : ""}
                    </td>
                    <td>
                      <CountryBadge code={b.countryCode} compact />
                    </td>
                    <td>
                      {b.raceSlug ? (
                        <Link
                          href={`/races/${b.raceSlug}`}
                          prefetch={false}
                          className="font-semibold text-ink hover:text-accent hover:underline"
                        >
                          {b.raceName}
                        </Link>
                      ) : (
                        <span className="font-semibold text-ink">
                          {b.raceName}
                        </span>
                      )}
                    </td>
                    <td className="font-medium text-ink">{b.broadcaster}</td>
                    <td>
                      <AccessTypePill accessType={b.accessType} />
                    </td>
                    <td className="text-right whitespace-nowrap">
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
                      <button
                        type="button"
                        onClick={() => void handleDeleteManualTv(b.id)}
                        aria-label={t("tv.deleteBroadcast")}
                        className="ml-1 inline-flex h-6 w-6 items-center justify-center rounded text-ink-muted hover:bg-surface-hover hover:text-red-600 cursor-pointer"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Recent Sync Runs Log */}
      <section className="overflow-hidden rounded-md border border-line bg-surface">
        <div className="border-b border-line bg-surface-subtle/60 px-3 py-2">
          <h2 className="text-xs font-bold uppercase tracking-wider text-ink">
            {t("sync.recentRuns")} ({status.recentRuns.length})
          </h2>
        </div>

        {status.recentRuns.length === 0 ? (
          <p className="p-4 text-xs text-ink-muted">{t("sync.noRunsYet")}</p>
        ) : (
          <div className="ucs-scroll">
            <table className="ucs-table">
              <thead>
                <tr>
                  <th className="w-[125px]">{t("sync.sourceKey")}</th>
                  <th className="w-[95px]">{t("sync.scope")}</th>
                  <th className="w-[100px]">{t("common.status")}</th>
                  <th className="w-[145px]">{t("sync.startedAt")}</th>
                  <th className="w-[82px] text-right">{t("sync.duration")}</th>
                  <th className="w-[110px] text-right">
                    {t("sync.recordsUpserted")}
                  </th>
                  <th>{t("sync.errorDetails")}</th>
                </tr>
              </thead>
              <tbody>
                {status.recentRuns.map((run) => (
                  <tr key={run.id}>
                    <td className="font-mono text-xs font-semibold text-ink">
                      {run.sourceKey}
                    </td>
                    <td className="font-mono text-xs text-ink-secondary">
                      {run.scope}
                    </td>
                    <td>
                      <StatusBadge status={run.status} />
                    </td>
                    <td className="font-mono text-xs text-ink-secondary whitespace-nowrap tnum">
                      {formatDateTime(run.startedAt, timezone, lang)}
                    </td>
                    <td className="text-right font-mono text-xs text-ink-secondary tnum">
                      {formatDurationMs(run.durationMs)}
                    </td>
                    <td className="text-right font-mono text-xs text-ink tnum">
                      {formatNumber(run.recordsUpserted, lang)} /{" "}
                      <span className="text-ink-muted">
                        {formatNumber(run.recordsProcessed, lang)}
                      </span>
                    </td>
                    <td className="max-w-[300px] truncate text-xs text-red-700 dark:text-red-300">
                      {run.errorMessage || "—"}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <TvBroadcastModal
        isOpen={tvModalOpen}
        onClose={() => setTvModalOpen(false)}
        onSaved={() => {
          void fetchManualBroadcasts();
          void fetchStatus();
        }}
        initialBroadcast={editingBroadcast}
        raceOptions={raceOptions}
      />
    </div>
  );
}
