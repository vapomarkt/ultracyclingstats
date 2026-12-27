import { and, count, gte, lte, ne } from "drizzle-orm";
import { getDb } from "@/db";
import { races } from "@/db/schema";
import { getPreferences } from "@/db/queries";
import { getTodayIso } from "@/lib/format";
import { isSyncRunning, runSync } from "./sync-engine";

interface SchedulerState {
  started: boolean;
  startupTimer?: ReturnType<typeof setTimeout>;
  fullSyncInterval?: ReturnType<typeof setInterval>;
  liveSyncInterval?: ReturnType<typeof setInterval>;
}

const globalForScheduler = globalThis as unknown as {
  __ucsSchedulerState?: SchedulerState;
};

function getSchedulerState(): SchedulerState {
  if (!globalForScheduler.__ucsSchedulerState) {
    globalForScheduler.__ucsSchedulerState = { started: false };
  }
  return globalForScheduler.__ucsSchedulerState;
}

function resolveIntervalHours(): number {
  const envVal = process.env.SYNC_INTERVAL_HOURS;
  if (envVal) {
    const parsed = Number(envVal);
    if (Number.isFinite(parsed) && parsed >= 1) {
      return Math.min(168, Math.round(parsed));
    }
  }
  try {
    const prefs = getPreferences();
    if (prefs.syncIntervalHours >= 1) {
      return Math.min(168, prefs.syncIntervalHours);
    }
  } catch {
    // DB might not be ready yet; fall back cleanly
  }
  return 6;
}

function hasRacesToday(): boolean {
  try {
    const db = getDb();
    const prefs = getPreferences(db);
    const today = getTodayIso(prefs.timezone);
    const todayCount =
      db
        .select({ c: count() })
        .from(races)
        .where(
          and(
            ne(races.status, "cancelled"),
            lte(races.startDate, today),
            gte(races.endDate, today)
          )
        )
        .get()?.c ?? 0;
    return todayCount > 0;
  } catch {
    return false;
  }
}

/**
 * Starts the lightweight Node.js background sync scheduler:
 * - Initial non-blocking full sync if SQLite has 0 races (after 3s boot delay)
 * - Full calendar/TV/rankings sync every `SYNC_INTERVAL_HOURS` (default 6h)
 * - Fast live/results refresh every 30 minutes on active race days
 */
export function startBackgroundScheduler(): void {
  if (process.env.DISABLE_AUTO_SYNC === "true") {
    return;
  }

  const state = getSchedulerState();
  if (state.started) {
    return;
  }
  state.started = true;

  const intervalHours = resolveIntervalHours();
  const fullIntervalMs = intervalHours * 60 * 60 * 1000;
  const liveIntervalMs = 30 * 60 * 1000;

  // 1. Safe delayed startup check: bootstrap data automatically when DB is empty
  state.startupTimer = setTimeout(() => {
    try {
      const db = getDb();
      const raceCount = db.select({ c: count() }).from(races).get()?.c ?? 0;
      if (raceCount === 0 && !isSyncRunning()) {
        console.info(
          "[UltraCyclingStats Scheduler] Empty database detected — starting initial background full sync..."
        );
        void runSync({ scope: "full" }).catch((err) => {
          console.error(
            "[UltraCyclingStats Scheduler] Initial sync failed:",
            err
          );
        });
      }
    } catch (err) {
      console.error(
        "[UltraCyclingStats Scheduler] Startup check failed:",
        err
      );
    }
  }, 3_000);
  state.startupTimer.unref();

  // 2. Periodic full sync (default every 6 hours)
  state.fullSyncInterval = setInterval(() => {
    if (isSyncRunning()) return;
    console.info(
      `[UltraCyclingStats Scheduler] Running scheduled full sync (interval=${intervalHours}h)...`
    );
    void runSync({ scope: "full" }).catch((err) => {
      console.error("[UltraCyclingStats Scheduler] Full sync failed:", err);
    });
  }, fullIntervalMs);
  state.fullSyncInterval.unref();

  // 3. Periodic race-day live & results refresh (every 30 minutes)
  state.liveSyncInterval = setInterval(() => {
    if (isSyncRunning() || !hasRacesToday()) return;
    console.info(
      "[UltraCyclingStats Scheduler] Race day detected — refreshing live events & results..."
    );
    void runSync({ scope: "live" })
      .then(() => runSync({ scope: "results" }))
      .catch((err) => {
        console.error("[UltraCyclingStats Scheduler] Live refresh failed:", err);
      });
  }, liveIntervalMs);
  state.liveSyncInterval.unref();
}

export function stopBackgroundScheduler(): void {
  const state = getSchedulerState();
  if (state.startupTimer) clearTimeout(state.startupTimer);
  if (state.fullSyncInterval) clearInterval(state.fullSyncInterval);
  if (state.liveSyncInterval) clearInterval(state.liveSyncInterval);
  state.startupTimer = undefined;
  state.fullSyncInterval = undefined;
  state.liveSyncInterval = undefined;
  state.started = false;
}
