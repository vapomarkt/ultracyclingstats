import fs from "fs";
import path from "path";
import Database from "better-sqlite3";
import {
  drizzle,
  type BetterSQLite3Database,
} from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type AppDatabase = BetterSQLite3Database<typeof schema>;

export const DEFAULT_PREFERENCES_MAP: Readonly<Record<string, string>> = {
  language: "de",
  theme: "system",
  defaultTvCountry: "DE",
  timezone: "Europe/Berlin",
  syncIntervalHours: "6",
};

const BOOTSTRAP_SQL = `
CREATE TABLE IF NOT EXISTS races (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  series_slug TEXT NOT NULL,
  name TEXT NOT NULL,
  season INTEGER NOT NULL,
  discipline TEXT NOT NULL DEFAULT 'road',
  gender TEXT NOT NULL DEFAULT 'men',
  age_category TEXT NOT NULL DEFAULT 'elite',
  uci_class TEXT,
  country_code TEXT,
  country_name TEXT,
  location TEXT,
  start_date TEXT NOT NULL,
  end_date TEXT NOT NULL,
  start_time_utc TEXT,
  is_stage_race INTEGER NOT NULL DEFAULT 0,
  stage_count INTEGER NOT NULL DEFAULT 1,
  distance_km REAL,
  elevation_m INTEGER,
  profile_type TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming',
  winner_name TEXT,
  winner_slug TEXT,
  winner_nationality TEXT,
  winner_team TEXT,
  official_website TEXT,
  live_timing_url TEXT,
  live_blog_url TEXT,
  startlist_pdf_url TEXT,
  source_urls_json TEXT,
  details_hydrated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_races_start_date ON races(start_date);
CREATE INDEX IF NOT EXISTS idx_races_end_date ON races(end_date);
CREATE INDEX IF NOT EXISTS idx_races_season ON races(season);
CREATE INDEX IF NOT EXISTS idx_races_discipline ON races(discipline);
CREATE INDEX IF NOT EXISTS idx_races_series_slug ON races(series_slug);
CREATE INDEX IF NOT EXISTS idx_races_status ON races(status);

CREATE TABLE IF NOT EXISTS stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  race_id INTEGER NOT NULL REFERENCES races(id) ON DELETE CASCADE,
  stage_number TEXT NOT NULL,
  stage_order INTEGER NOT NULL DEFAULT 1,
  name TEXT NOT NULL,
  date TEXT,
  start_time_utc TEXT,
  end_time_utc TEXT,
  start_location TEXT,
  finish_location TEXT,
  distance_km REAL,
  elevation_m INTEGER,
  profile_type TEXT,
  profile_points_json TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming',
  winner_name TEXT,
  winner_slug TEXT,
  winner_team TEXT,
  source_url TEXT
);

CREATE INDEX IF NOT EXISTS idx_stages_race_order ON stages(race_id, stage_order);

CREATE TABLE IF NOT EXISTS teams (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  code TEXT,
  discipline TEXT NOT NULL DEFAULT 'road',
  gender TEXT NOT NULL DEFAULT 'men',
  category TEXT,
  country_code TEXT,
  season INTEGER,
  uci_rank INTEGER,
  uci_points REAL,
  season_wins INTEGER NOT NULL DEFAULT 0,
  jersey_color TEXT,
  source_urls_json TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_teams_name ON teams(name);
CREATE INDEX IF NOT EXISTS idx_teams_discipline_rank ON teams(discipline, gender, uci_rank);

CREATE TABLE IF NOT EXISTS riders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  full_name TEXT NOT NULL,
  first_name TEXT,
  last_name TEXT,
  nationality TEXT,
  gender TEXT NOT NULL DEFAULT 'men',
  birth_date TEXT,
  birth_place TEXT,
  height_cm INTEGER,
  weight_kg REAL,
  team_id INTEGER REFERENCES teams(id) ON DELETE SET NULL,
  team_name TEXT,
  disciplines TEXT NOT NULL DEFAULT 'road',
  specialty TEXT,
  uci_road_rank INTEGER,
  uci_road_points REAL,
  uci_cx_rank INTEGER,
  uci_cx_points REAL,
  career_wins INTEGER NOT NULL DEFAULT 0,
  palmares_json TEXT,
  upcoming_program_json TEXT,
  source_urls_json TEXT,
  details_hydrated_at TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_riders_full_name ON riders(full_name);
CREATE INDEX IF NOT EXISTS idx_riders_team_id ON riders(team_id);
CREATE INDEX IF NOT EXISTS idx_riders_nationality ON riders(nationality);
CREATE INDEX IF NOT EXISTS idx_riders_uci_road_rank ON riders(uci_road_rank);
CREATE INDEX IF NOT EXISTS idx_riders_uci_cx_rank ON riders(uci_cx_rank);

CREATE TABLE IF NOT EXISTS race_results (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  race_id INTEGER NOT NULL REFERENCES races(id) ON DELETE CASCADE,
  stage_id INTEGER REFERENCES stages(id) ON DELETE CASCADE,
  classification TEXT NOT NULL DEFAULT 'result',
  rank INTEGER,
  rank_label TEXT,
  rider_id INTEGER REFERENCES riders(id) ON DELETE SET NULL,
  rider_name TEXT NOT NULL,
  rider_slug TEXT,
  rider_nationality TEXT,
  team_name TEXT,
  team_slug TEXT,
  time_text TEXT,
  gap_seconds INTEGER,
  points REAL,
  uci_points REAL,
  age INTEGER,
  source TEXT
);

CREATE INDEX IF NOT EXISTS idx_race_results_race_class_rank ON race_results(race_id, classification, rank);
CREATE INDEX IF NOT EXISTS idx_race_results_rider_id ON race_results(rider_id);
CREATE INDEX IF NOT EXISTS idx_race_results_rider_slug ON race_results(rider_slug);
CREATE INDEX IF NOT EXISTS idx_race_results_stage_id ON race_results(stage_id);

CREATE TABLE IF NOT EXISTS startlist_entries (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  race_id INTEGER NOT NULL REFERENCES races(id) ON DELETE CASCADE,
  rider_id INTEGER REFERENCES riders(id) ON DELETE SET NULL,
  rider_name TEXT NOT NULL,
  rider_slug TEXT,
  rider_nationality TEXT,
  team_name TEXT,
  team_slug TEXT,
  bib_number TEXT,
  is_favorite INTEGER NOT NULL DEFAULT 0,
  favorite_stars INTEGER NOT NULL DEFAULT 0,
  status TEXT DEFAULT 'confirmed',
  source TEXT
);

CREATE INDEX IF NOT EXISTS idx_startlist_race_id ON startlist_entries(race_id);
CREATE INDEX IF NOT EXISTS idx_startlist_rider_slug ON startlist_entries(rider_slug);

CREATE TABLE IF NOT EXISTS race_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  series_slug TEXT NOT NULL,
  year INTEGER NOT NULL,
  race_name TEXT NOT NULL,
  winner_name TEXT NOT NULL,
  winner_slug TEXT,
  winner_nationality TEXT,
  winner_team TEXT,
  second_name TEXT,
  third_name TEXT,
  source TEXT
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_race_history_series_year ON race_history(series_slug, year);

CREATE TABLE IF NOT EXISTS tv_broadcasts (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  race_id INTEGER REFERENCES races(id) ON DELETE CASCADE,
  race_name_fallback TEXT,
  stage_id INTEGER REFERENCES stages(id) ON DELETE SET NULL,
  country_code TEXT NOT NULL,
  country_name TEXT,
  broadcaster TEXT NOT NULL,
  access_type TEXT NOT NULL DEFAULT 'pay',
  start_time_utc TEXT,
  end_time_utc TEXT,
  date TEXT NOT NULL,
  stream_url TEXT,
  guide_url TEXT,
  notes TEXT,
  source TEXT NOT NULL DEFAULT 'manual',
  is_manual INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_tv_broadcasts_date_country ON tv_broadcasts(date, country_code);
CREATE INDEX IF NOT EXISTS idx_tv_broadcasts_race_id ON tv_broadcasts(race_id);

CREATE TABLE IF NOT EXISTS uci_rankings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  discipline TEXT NOT NULL DEFAULT 'road',
  gender TEXT NOT NULL DEFAULT 'men',
  ranking_type TEXT NOT NULL DEFAULT 'individual',
  rank INTEGER NOT NULL,
  prev_rank INTEGER,
  entity_name TEXT NOT NULL,
  entity_slug TEXT,
  nationality TEXT,
  team_name TEXT,
  points REAL NOT NULL DEFAULT 0,
  snapshot_date TEXT NOT NULL,
  source TEXT
);

CREATE INDEX IF NOT EXISTS idx_uci_rankings_lookup ON uci_rankings(discipline, gender, ranking_type, rank);
CREATE INDEX IF NOT EXISTS idx_uci_rankings_snapshot ON uci_rankings(snapshot_date);

CREATE TABLE IF NOT EXISTS live_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  race_id INTEGER REFERENCES races(id) ON DELETE SET NULL,
  slug TEXT NOT NULL UNIQUE,
  race_name TEXT NOT NULL,
  stage_name TEXT,
  discipline TEXT NOT NULL DEFAULT 'road',
  gender TEXT NOT NULL DEFAULT 'men',
  uci_class TEXT,
  date TEXT NOT NULL,
  start_time_utc TEXT,
  status TEXT NOT NULL DEFAULT 'upcoming_today',
  route_summary TEXT,
  distance_km REAL,
  km_remaining REAL,
  progress_pct REAL,
  tracker_links_json TEXT,
  live_updates_json TEXT,
  podium_json TEXT,
  source TEXT,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE INDEX IF NOT EXISTS idx_live_events_status ON live_events(status);
CREATE INDEX IF NOT EXISTS idx_live_events_date ON live_events(date);
CREATE INDEX IF NOT EXISTS idx_live_events_race_id ON live_events(race_id);

CREATE TABLE IF NOT EXISTS watchlist_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  entity_type TEXT NOT NULL,
  entity_slug TEXT NOT NULL,
  entity_name TEXT NOT NULL,
  meta_json TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_watchlist_entity ON watchlist_items(entity_type, entity_slug);

CREATE TABLE IF NOT EXISTS app_preferences (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE IF NOT EXISTS sync_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_key TEXT NOT NULL,
  scope TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'running',
  started_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  finished_at TEXT,
  duration_ms INTEGER,
  records_processed INTEGER NOT NULL DEFAULT 0,
  records_upserted INTEGER NOT NULL DEFAULT 0,
  error_message TEXT,
  details_json TEXT
);

CREATE INDEX IF NOT EXISTS idx_sync_runs_source_started ON sync_runs(source_key, started_at);
`;

export function getDatabasePath(): string {
  return (
    process.env.DATABASE_PATH ||
    path.join(process.cwd(), "data", "ultracyclingstats.db")
  );
}

export function bootstrapDatabase(sqlite: Database.Database): void {
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  sqlite.pragma("busy_timeout = 5000");
  sqlite.pragma("synchronous = NORMAL");

  sqlite.exec(BOOTSTRAP_SQL);

  const insertPref = sqlite.prepare(
    `INSERT OR IGNORE INTO app_preferences (key, value, updated_at) VALUES (?, ?, ?)`
  );
  const now = new Date().toISOString();
  const seedPrefs = sqlite.transaction(() => {
    for (const [key, value] of Object.entries(DEFAULT_PREFERENCES_MAP)) {
      insertPref.run(key, value, now);
    }
  });
  seedPrefs();
}

function openSqliteConnection(dbPath: string): {
  sqlite: Database.Database;
  db: AppDatabase;
} {
  if (dbPath !== ":memory:") {
    const dir = path.dirname(dbPath);
    if (dir && dir !== ".") {
      fs.mkdirSync(dir, { recursive: true });
    }
  }

  const sqlite = new Database(dbPath);
  bootstrapDatabase(sqlite);
  const db = drizzle(sqlite, { schema });
  return { sqlite, db };
}

interface GlobalDbState {
  sqlite?: Database.Database;
  db?: AppDatabase;
  dbPath?: string;
  testOverride?: {
    db: AppDatabase;
    sqlite?: Database.Database;
  } | null;
}

const globalForDb = globalThis as unknown as {
  __ultraCyclingStatsDbState?: GlobalDbState;
};

function getGlobalState(): GlobalDbState {
  if (!globalForDb.__ultraCyclingStatsDbState) {
    globalForDb.__ultraCyclingStatsDbState = {};
  }
  return globalForDb.__ultraCyclingStatsDbState;
}

function ensureSingleton(): { sqlite: Database.Database; db: AppDatabase } {
  const state = getGlobalState();
  const targetPath = getDatabasePath();

  if (state.sqlite && state.db && state.dbPath === targetPath) {
    return { sqlite: state.sqlite, db: state.db };
  }

  if (state.sqlite) {
    try {
      state.sqlite.close();
    } catch {
      // Ignore close error on reload
    }
  }

  const conn = openSqliteConnection(targetPath);
  state.sqlite = conn.sqlite;
  state.db = conn.db;
  state.dbPath = targetPath;
  return conn;
}

export function getDb(): AppDatabase {
  const state = getGlobalState();
  if (state.testOverride) {
    return state.testOverride.db;
  }
  return ensureSingleton().db;
}

export function getSqlite(): Database.Database {
  const state = getGlobalState();
  if (state.testOverride?.sqlite) {
    return state.testOverride.sqlite;
  }
  return ensureSingleton().sqlite;
}

export function closeDb(): void {
  const state = getGlobalState();
  if (state.sqlite) {
    try {
      state.sqlite.close();
    } catch {
      // Ignore
    }
    state.sqlite = undefined;
    state.db = undefined;
    state.dbPath = undefined;
  }
}

/**
 * Creates an isolated SQLite + Drizzle instance for Vitest runs (supports file paths or ":memory:").
 */
export function createDbForTesting(dbPath: string): {
  db: AppDatabase;
  sqlite: Database.Database;
  close: () => void;
} {
  const { sqlite, db } = openSqliteConnection(dbPath);
  return {
    db,
    sqlite,
    close: () => {
      try {
        sqlite.close();
      } catch {
        // Ignore double close
      }
    },
  };
}

/**
 * Temporarily redirects singleton `db` / `getDb()` calls to an isolated test database instance.
 */
export function setDbForTesting(
  testDb: AppDatabase,
  testSqlite?: Database.Database
): void {
  const state = getGlobalState();
  state.testOverride = { db: testDb, sqlite: testSqlite };
}

export function resetDbForTesting(): void {
  const state = getGlobalState();
  state.testOverride = null;
}

/**
 * Lazy singleton proxy so importing `db` never opens SQLite until a query actually executes,
 * and seamlessly respects `setDbForTesting` in isolated test runs.
 */
export const db: AppDatabase = new Proxy({} as AppDatabase, {
  get(_target, prop) {
    const instance = getDb();
    const value = Reflect.get(instance, prop, instance);
    return typeof value === "function" ? value.bind(instance) : value;
  },
});

export * from "./schema";
