import { and, eq, gt, gte, inArray, lt, lte, ne, sql } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  liveEvents,
  raceResults,
  races,
  syncRuns,
  tvBroadcasts,
} from "@/db/schema";
import { getPreferences } from "@/db/queries";
import { getTodayIso, safeJsonParse } from "@/lib/format";
import type {
  Discipline,
  Gender,
  LiveEventStatus,
  PodiumEntry,
  RaceStatus,
  SourceAdapter,
  SourceSyncResult,
  SourceUrlsMap,
  SyncScope,
  TrackerLink,
} from "@/lib/types";
import { cyclocross24Adapter } from "./adapters/cyclocross24";
import { domestiqueAdapter } from "./adapters/domestique";
import { firstCyclingAdapter } from "./adapters/firstcycling";
import { radsportNewsAdapter } from "./adapters/radsport-news";
import { uciAdapter } from "./adapters/uci";
import { upsertLiveEventNormalized } from "./normalizer";

export const ADAPTERS: readonly SourceAdapter[] = [
  uciAdapter,
  domestiqueAdapter,
  cyclocross24Adapter,
  firstCyclingAdapter,
  radsportNewsAdapter,
];

export function getAdapterByKey(key: string): SourceAdapter | undefined {
  const normalized = key.trim().toLowerCase();
  return ADAPTERS.find((a) => a.key === normalized);
}

// Store active lock set on globalThis so Next.js HMR does not reset locks
const globalForSync = globalThis as unknown as {
  __ucsActiveSyncLocks?: Set<string>;
};

function getLockSet(): Set<string> {
  if (!globalForSync.__ucsActiveSyncLocks) {
    globalForSync.__ucsActiveSyncLocks = new Set<string>();
  }
  return globalForSync.__ucsActiveSyncLocks;
}

export function isSyncRunning(sourceKey?: string): boolean {
  const locks = getLockSet();
  if (!sourceKey || sourceKey === "all") {
    return locks.size > 0;
  }
  return locks.has(sourceKey.trim().toLowerCase());
}

function cleanupStaleRunningSyncs(database: AppDatabase): void {
  const cutoff = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  database
    .update(syncRuns)
    .set({
      status: "error",
      finishedAt: new Date().toISOString(),
      errorMessage: "Marked failed after exceeding 30-minute stale lock window",
    })
    .where(and(eq(syncRuns.status, "running"), lt(syncRuns.startedAt, cutoff)))
    .run();
}

/**
 * Cleans up invalid automated rows without ever touching user manual TV overrides (`isManual = 1`):
 * 1. Deletes automated `tv_broadcasts` with invalid non-alpha `country_code` (e.g. stage numbers "10".."21") or empty/garbage broadcaster.
 * 2. Normalizes Cyclocross24 ditto time marks (`''`, `"`, `""`, `'`) -> `"s.t."`.
 * 3. Ensures historical `live_events` (`date < todayIso`) have `status = "recent"` and clean `progressPct` (`100` if podium present, else `null`), and removes accidental future `"recent"` rows.
 */
export function cleanupInvalidSyncedRows(
  database: AppDatabase = getDb(),
  todayIso?: string,
  nowIso?: string
): {
  invalidBroadcastsDeleted: number;
  dittoTimesFixed: number;
  historicalLiveEventsFixed: number;
} {
  const effectiveToday = todayIso ?? getTodayIso(getPreferences(database).timezone);
  const effectiveNow = nowIso ?? new Date().toISOString();

  // 1. Delete non-manual TV broadcasts with non-alpha country codes or empty/garbage broadcasters
  const deletedTv = database
    .delete(tvBroadcasts)
    .where(
      and(
        eq(tvBroadcasts.isManual, 0),
        sql`(
          (${tvBroadcasts.countryCode} NOT GLOB '[A-Z][A-Z]' AND ${tvBroadcasts.countryCode} != 'INT')
          OR length(trim(${tvBroadcasts.broadcaster})) = 0
          OR length(trim(${tvBroadcasts.broadcaster})) > 65
        )`
      )
    )
    .returning({ id: tvBroadcasts.id })
    .all();

  // 2. Fix ditto time marks ('', ", "", ') -> "s.t."
  const fixedTimes = database
    .update(raceResults)
    .set({ timeText: "s.t." })
    .where(inArray(raceResults.timeText, ["''", '"', '""', "'", "”", "’’"]))
    .returning({ id: raceResults.id })
    .all();

  // 3. Ensure past live_events have status = "recent" and accurate progressPct/kmRemaining
  const pastEvents = database
    .select()
    .from(liveEvents)
    .where(lt(liveEvents.date, effectiveToday))
    .all();

  let historicalLiveEventsFixed = 0;
  for (const ev of pastEvents) {
    const podium = safeJsonParse<PodiumEntry[]>(ev.podiumJson, []);
    const targetProgress = podium.length > 0 ? 100 : null;
    const targetKmRemaining = podium.length > 0 ? 0 : null;
    if (
      ev.status !== "recent" ||
      ev.progressPct !== targetProgress ||
      ev.kmRemaining !== targetKmRemaining
    ) {
      database
        .update(liveEvents)
        .set({
          status: "recent",
          progressPct: targetProgress,
          kmRemaining: targetKmRemaining,
          updatedAt: effectiveNow,
        })
        .where(eq(liveEvents.id, ev.id))
        .run();
      historicalLiveEventsFixed++;
    }
  }

  // Purge accidental future "recent" rows
  database
    .delete(liveEvents)
    .where(and(eq(liveEvents.status, "recent"), gt(liveEvents.date, effectiveToday)))
    .run();

  return {
    invalidBroadcastsDeleted: deletedTv.length,
    dittoTimesFixed: fixedTimes.length,
    historicalLiveEventsFixed,
  };
}

/**
 * Recomputes dynamic race statuses (`upcoming` / `live` / `finished`) based on
 * today's date & results, and populates/updates `liveEvents` for today's races
 * with official tracker links (UCI / Tissot / ChronoRace / Domestique / Radsport-News).
 */
export function refreshDynamicRaceStatusesAndLiveHub(
  database: AppDatabase = getDb()
): { racesUpdated: number; liveEventsRefreshed: number } {
  const prefs = getPreferences(database);
  const todayIso = getTodayIso(prefs.timezone);
  const nowMs = Date.now();
  const nowIso = new Date(nowMs).toISOString();

  let racesUpdated = 0;
  let liveEventsRefreshed = 0;

  // 1. Mark past races (endDate < today) as finished
  const pastUnfinished = database
    .select({ id: races.id })
    .from(races)
    .where(
      and(
        ne(races.status, "cancelled"),
        ne(races.status, "finished"),
        lt(races.endDate, todayIso)
      )
    )
    .all();

  if (pastUnfinished.length > 0) {
    database
      .update(races)
      .set({ status: "finished", updatedAt: nowIso })
      .where(
        and(
          ne(races.status, "cancelled"),
          ne(races.status, "finished"),
          lt(races.endDate, todayIso)
        )
      )
      .run();
    racesUpdated += pastUnfinished.length;
  }

  // 2. Clean up any legacy invalid synced rows (non-alpha TV country codes, ditto time marks, stale live_events)
  cleanupInvalidSyncedRows(database, todayIso, nowIso);

  // 3. Evaluate races scheduled today (startDate <= today <= endDate)
  const todayRaces = database
    .select()
    .from(races)
    .where(
      and(
        ne(races.status, "cancelled"),
        lte(races.startDate, todayIso),
        gte(races.endDate, todayIso)
      )
    )
    .all();

  for (const race of todayRaces) {
    const startMs = race.startTimeUtc ? Date.parse(race.startTimeUtc) : NaN;
    const hasStarted = Number.isFinite(startMs) ? startMs <= nowMs : true;
    const isFinishedToday =
      Boolean(race.winnerName) && (!race.isStageRace || race.endDate === todayIso);

    const nextRaceStatus: RaceStatus = isFinishedToday
      ? "finished"
      : hasStarted
        ? "live"
        : "upcoming";

    if (race.status !== nextRaceStatus) {
      database
        .update(races)
        .set({ status: nextRaceStatus, updatedAt: nowIso })
        .where(eq(races.id, race.id))
        .run();
      racesUpdated++;
    }

    // Build automatic tracker links even when no external liveblog exists yet
    const urls = safeJsonParse<SourceUrlsMap>(race.sourceUrlsJson, {});
    const trackerLinks: TrackerLink[] = [];

    if (race.liveTimingUrl) {
      trackerLinks.push({
        label: race.liveTimingUrl.includes("chronorace")
          ? "ChronoRace Live Timing"
          : "Official Live Timing",
        url: race.liveTimingUrl,
        type: "live_timing",
      });
    }
    if (race.liveBlogUrl) {
      trackerLinks.push({
        label: race.liveBlogUrl.includes("radsport-news")
          ? "Radsport-News Live-Ticker"
          : "Domestique Liveblog",
        url: race.liveBlogUrl,
        type: "live_blog",
      });
    }
    if (urls.uci) {
      trackerLinks.push({
        label: "UCI Official Event Page",
        url: urls.uci,
        type: "uci",
      });
    }
    if (race.discipline === "road" && race.uciClass && /UWT|WWT|WC/i.test(race.uciClass)) {
      trackerLinks.push({
        label: "Tissot Timing Live",
        url: "https://www.tissottiming.com/",
        type: "live_timing",
      });
    }
    if (urls.domestique) {
      trackerLinks.push({
        label: "Domestique Race Page",
        url: urls.domestique,
        type: "other",
      });
    }
    if (urls.cyclocross24EventUrl) {
      trackerLinks.push({
        label: "Cyclocross24 Hub",
        url: urls.cyclocross24EventUrl,
        type: "other",
      });
    }
    if (urls.radsportNewsLive) {
      trackerLinks.push({
        label: "Radsport-News Live-Ticker (DE)",
        url: urls.radsportNewsLive,
        type: "live_blog",
      });
    }
    if (race.officialWebsite) {
      trackerLinks.push({
        label: "Official Website",
        url: race.officialWebsite,
        type: "official",
      });
    }

    // Only auto-create live_events for Elite races (or if timing/blog already attached)
    if (
      race.ageCategory !== "elite" &&
      !race.liveTimingUrl &&
      !race.liveBlogUrl
    ) {
      continue;
    }

    const liveStatus: LiveEventStatus = isFinishedToday
      ? "finished_today"
      : hasStarted
        ? "live"
        : "upcoming_today";

    const podium: PodiumEntry[] = race.winnerName
      ? [
          {
            rank: 1,
            riderName: race.winnerName,
            riderSlug: race.winnerSlug,
            riderNationality: race.winnerNationality,
            teamName: race.winnerTeam,
          },
        ]
      : [];

    upsertLiveEventNormalized(
      {
        raceId: race.id,
        slug: race.slug,
        raceName: race.name,
        stageName:
          race.discipline === "cyclocross"
            ? race.gender === "women"
              ? "Women Elite"
              : "Men Elite"
            : null,
        discipline: (race.discipline as Discipline) || "road",
        gender: (race.gender as Gender) || "men",
        uciClass: race.uciClass,
        date: todayIso,
        startTimeUtc: race.startTimeUtc,
        status: liveStatus,
        routeSummary: race.location,
        distanceKm: race.distanceKm,
        trackerLinks,
        podium,
        source: "sync-engine",
      },
      database
    );
    liveEventsRefreshed++;
  }

  return { racesUpdated, liveEventsRefreshed };
}

export interface RunSyncOptions {
  sourceKey?: string;
  scope?: SyncScope;
  database?: AppDatabase;
}

export interface RunSyncSummary {
  scope: SyncScope;
  startedAt: string;
  finishedAt: string;
  durationMs: number;
  results: SourceSyncResult[];
  housekeeping: {
    racesUpdated: number;
    liveEventsRefreshed: number;
  };
}

/**
 * Runs one or all source adapters with per-source concurrency locks, isolated
 * error handling, `sync_runs` persistence, and post-sync live-hub refresh.
 */
export async function runSync(
  options: RunSyncOptions = {}
): Promise<RunSyncSummary> {
  const database = options.database ?? getDb();
  const scope: SyncScope = options.scope ?? "full";
  const sourceKey = options.sourceKey?.trim().toLowerCase();

  cleanupStaleRunningSyncs(database);
  cleanupInvalidSyncedRows(database);

  const selectedAdapters: SourceAdapter[] =
    !sourceKey || sourceKey === "all"
      ? [...ADAPTERS]
      : (() => {
          const found = getAdapterByKey(sourceKey);
          if (!found) {
            throw new Error(`Unknown source adapter "${options.sourceKey}"`);
          }
          return [found];
        })();

  const runStartMs = Date.now();
  const runStartedAt = new Date(runStartMs).toISOString();
  const results: SourceSyncResult[] = [];
  const locks = getLockSet();

  for (const adapter of selectedAdapters) {
    // Skip adapter cleanly if requested scope isn't supported (except "full")
    if (scope !== "full" && !adapter.supportedScopes.includes(scope)) {
      continue;
    }

    if (locks.has(adapter.key)) {
      results.push({
        sourceKey: adapter.key,
        scope,
        status: "partial",
        recordsProcessed: 0,
        recordsUpserted: 0,
        errorMessage: `Skipped: sync already running for "${adapter.key}"`,
        details: { skipped: true },
      });
      continue;
    }

    locks.add(adapter.key);
    const adapterStartMs = Date.now();
    const adapterStartedAt = new Date(adapterStartMs).toISOString();

    const insertedRun = database
      .insert(syncRuns)
      .values({
        sourceKey: adapter.key,
        scope,
        status: "running",
        startedAt: adapterStartedAt,
        recordsProcessed: 0,
        recordsUpserted: 0,
      })
      .returning({ id: syncRuns.id })
      .get();

    try {
      const res = await adapter.sync(scope, { database });
      const finishedMs = Date.now();
      const finishedAt = new Date(finishedMs).toISOString();
      const durationMs = finishedMs - adapterStartMs;

      database
        .update(syncRuns)
        .set({
          status: res.status,
          finishedAt,
          durationMs,
          recordsProcessed: res.recordsProcessed,
          recordsUpserted: res.recordsUpserted,
          errorMessage: res.errorMessage ?? null,
          detailsJson: res.details ? JSON.stringify(res.details) : null,
        })
        .where(eq(syncRuns.id, insertedRun.id))
        .run();

      results.push(res);
    } catch (error) {
      const finishedMs = Date.now();
      const finishedAt = new Date(finishedMs).toISOString();
      const durationMs = finishedMs - adapterStartMs;
      const errMsg = error instanceof Error ? error.message : String(error);

      database
        .update(syncRuns)
        .set({
          status: "error",
          finishedAt,
          durationMs,
          recordsProcessed: 0,
          recordsUpserted: 0,
          errorMessage: errMsg,
        })
        .where(eq(syncRuns.id, insertedRun.id))
        .run();

      results.push({
        sourceKey: adapter.key,
        scope,
        status: "error",
        recordsProcessed: 0,
        recordsUpserted: 0,
        errorMessage: errMsg,
      });
    } finally {
      locks.delete(adapter.key);
    }
  }

  const housekeeping = refreshDynamicRaceStatusesAndLiveHub(database);
  const runFinishedMs = Date.now();

  return {
    scope,
    startedAt: runStartedAt,
    finishedAt: new Date(runFinishedMs).toISOString(),
    durationMs: runFinishedMs - runStartMs,
    results,
    housekeeping,
  };
}
