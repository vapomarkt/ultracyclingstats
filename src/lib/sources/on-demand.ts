import { count, eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  raceHistory,
  raceResults,
  races,
  riders,
  stages,
  syncRuns,
} from "@/db/schema";
import { getRaceDetailBySlug, getRiderDetailBySlug } from "@/db/queries";
import { safeJsonParse } from "@/lib/format";
import type {
  RaceDetailDto,
  RiderDetailDto,
  SourceUrlsMap,
} from "@/lib/types";
import {
  hydrateCyclocross24Race,
  hydrateCyclocross24Rider,
} from "./adapters/cyclocross24";
import {
  hydrateDomestiqueRace,
  hydrateDomestiqueRider,
} from "./adapters/domestique";

const RACE_STALE_MS = 6 * 60 * 60 * 1000; // 6 hours
const RIDER_STALE_MS = 24 * 60 * 60 * 1000; // 24 hours

function isTimestampStale(iso: string | null | undefined, maxAgeMs: number): boolean {
  if (!iso) return true;
  const parsed = Date.parse(iso);
  if (Number.isNaN(parsed)) return true;
  return Date.now() - parsed > maxAgeMs;
}

/**
 * On-demand deep race hydration: checks freshness (6h TTL or missing stages/results/history),
 * invokes the right discipline adapter (`domestique` for Road, `cyclocross24` for CX),
 * caches permanently in SQLite, logs an `on_demand` sync run, and returns fresh `RaceDetailDto`.
 */
export async function hydrateRaceOnDemand(
  slug: string,
  force: boolean = false,
  database: AppDatabase = getDb()
): Promise<RaceDetailDto | null> {
  const cleanedSlug = slug.trim();
  if (!cleanedSlug) return null;

  const raceRow = database
    .select()
    .from(races)
    .where(eq(races.slug, cleanedSlug))
    .get();

  if (!raceRow) return null;

  const existingStages =
    database
      .select({ c: count() })
      .from(stages)
      .where(eq(stages.raceId, raceRow.id))
      .get()?.c ?? 0;

  const existingResults =
    database
      .select({ c: count() })
      .from(raceResults)
      .where(eq(raceResults.raceId, raceRow.id))
      .get()?.c ?? 0;

  const existingHistory =
    database
      .select({ c: count() })
      .from(raceHistory)
      .where(eq(raceHistory.seriesSlug, raceRow.seriesSlug))
      .get()?.c ?? 0;

  const needsHydration =
    force ||
    isTimestampStale(raceRow.detailsHydratedAt, RACE_STALE_MS) ||
    (raceRow.isStageRace && existingStages === 0) ||
    (raceRow.status === "finished" && existingResults <= 1) ||
    existingHistory === 0;

  if (!needsHydration) {
    return getRaceDetailBySlug(cleanedSlug, database);
  }

  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const runRow = database
    .insert(syncRuns)
    .values({
      sourceKey: "on_demand",
      scope: "race_detail",
      status: "running",
      startedAt,
      recordsProcessed: 1,
      recordsUpserted: 0,
      detailsJson: JSON.stringify({ slug: cleanedSlug, discipline: raceRow.discipline }),
    })
    .returning({ id: syncRuns.id })
    .get();

  try {
    let upserted = 0;
    let errorMsg: string | null = null;
    const details: Record<string, unknown> = {
      slug: cleanedSlug,
      discipline: raceRow.discipline,
    };

    if (raceRow.discipline === "cyclocross") {
      const res = await hydrateCyclocross24Race(raceRow, database);
      upserted = res.resultsCount + res.broadcastsCount;
      errorMsg = res.error ?? null;
      details.cyclocross24 = res;
    } else {
      const res = await hydrateDomestiqueRace(raceRow, database);
      upserted = res.stagesCount + res.resultsCount + res.startlistCount;
      errorMsg = res.error ?? null;
      details.domestique = res;
    }

    const finishedMs = Date.now();
    database
      .update(syncRuns)
      .set({
        status: errorMsg ? (upserted > 0 ? "partial" : "error") : "success",
        finishedAt: new Date(finishedMs).toISOString(),
        durationMs: finishedMs - startedMs,
        recordsProcessed: 1,
        recordsUpserted: upserted,
        errorMessage: errorMsg,
        detailsJson: JSON.stringify(details),
      })
      .where(eq(syncRuns.id, runRow.id))
      .run();
  } catch (error) {
    const finishedMs = Date.now();
    database
      .update(syncRuns)
      .set({
        status: "error",
        finishedAt: new Date(finishedMs).toISOString(),
        durationMs: finishedMs - startedMs,
        errorMessage: error instanceof Error ? error.message : String(error),
      })
      .where(eq(syncRuns.id, runRow.id))
      .run();
  }

  return getRaceDetailBySlug(cleanedSlug, database);
}

/**
 * On-demand deep rider hydration: fetches bio, palmarès, multi-year results, and
 * upcoming race program from Domestique (Road) and/or Cyclocross24 (CX), caches in SQLite,
 * logs an `on_demand` sync run, and returns fresh `RiderDetailDto`.
 */
export async function hydrateRiderOnDemand(
  slug: string,
  force: boolean = false,
  database: AppDatabase = getDb()
): Promise<RiderDetailDto | null> {
  const cleanedSlug = slug.trim();
  if (!cleanedSlug) return null;

  const riderRow = database
    .select()
    .from(riders)
    .where(eq(riders.slug, cleanedSlug))
    .get();

  if (!riderRow) return null;

  const needsHydration =
    force || isTimestampStale(riderRow.detailsHydratedAt, RIDER_STALE_MS);

  if (!needsHydration) {
    return getRiderDetailBySlug(cleanedSlug, database);
  }

  const startedMs = Date.now();
  const startedAt = new Date(startedMs).toISOString();
  const runRow = database
    .insert(syncRuns)
    .values({
      sourceKey: "on_demand",
      scope: "rider_detail",
      status: "running",
      startedAt,
      recordsProcessed: 1,
      recordsUpserted: 0,
      detailsJson: JSON.stringify({ slug: cleanedSlug }),
    })
    .returning({ id: syncRuns.id })
    .get();

  try {
    const urls = safeJsonParse<SourceUrlsMap>(riderRow.sourceUrlsJson, {});
    const disciplines = (riderRow.disciplines || "road")
      .split(",")
      .map((d) => d.trim().toLowerCase());

    const shouldTryDomestique =
      disciplines.includes("road") ||
      Boolean(urls.domestique) ||
      riderRow.uciRoadRank !== null;
    const shouldTryCx24 =
      disciplines.includes("cyclocross") ||
      Boolean(urls.cyclocross24) ||
      riderRow.uciCxRank !== null;

    let totalUpserted = 0;
    let anyHydrated = false;
    const errors: string[] = [];
    const details: Record<string, unknown> = { slug: cleanedSlug };

    if (shouldTryDomestique) {
      const domRes = await hydrateDomestiqueRider(riderRow, database);
      details.domestique = domRes;
      if (domRes.hydrated) {
        anyHydrated = true;
        totalUpserted += 1 + domRes.resultsLinked;
      } else if (domRes.error) {
        errors.push(`domestique: ${domRes.error}`);
      }
    }

    if (shouldTryCx24) {
      // Reload latest riderRow so CX hydration merges cleanly on top of Road hydration
      const refreshedRider =
        database
          .select()
          .from(riders)
          .where(eq(riders.id, riderRow.id))
          .get() ?? riderRow;

      const cxRes = await hydrateCyclocross24Rider(refreshedRider, database);
      details.cyclocross24 = cxRes;
      if (cxRes.hydrated) {
        anyHydrated = true;
        totalUpserted += 1 + cxRes.resultsLinked;
      } else if (cxRes.error) {
        errors.push(`cyclocross24: ${cxRes.error}`);
      }
    }

    const finishedMs = Date.now();
    const status =
      errors.length === 0
        ? "success"
        : anyHydrated
          ? "partial"
          : "error";

    database
      .update(syncRuns)
      .set({
        status,
        finishedAt: new Date(finishedMs).toISOString(),
        durationMs: finishedMs - startedMs,
        recordsProcessed: 1,
        recordsUpserted: totalUpserted,
        errorMessage: errors.length > 0 ? errors.join("; ") : null,
        detailsJson: JSON.stringify(details),
      })
      .where(eq(syncRuns.id, runRow.id))
      .run();
  } catch (error) {
    const finishedMs = Date.now();
    database
      .update(syncRuns)
      .set({
        status: "error",
        finishedAt: new Date(finishedMs).toISOString(),
        durationMs: finishedMs - startedMs,
        errorMessage: error instanceof Error ? error.message : String(error),
      })
      .where(eq(syncRuns.id, runRow.id))
      .run();
  }

  return getRiderDetailBySlug(cleanedSlug, database);
}
