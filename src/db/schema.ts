import { relations, sql } from "drizzle-orm";
import {
  index,
  integer,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

const NOW_ISO_SQL = sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`;

// ---------------------------------------------------------------------------
// 1. races
// ---------------------------------------------------------------------------
export const races = sqliteTable(
  "races",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    seriesSlug: text("series_slug").notNull(),
    name: text("name").notNull(),
    season: integer("season").notNull(),
    discipline: text("discipline").notNull().default("road"),
    gender: text("gender").notNull().default("men"),
    ageCategory: text("age_category").notNull().default("elite"),
    uciClass: text("uci_class"),
    countryCode: text("country_code"),
    countryName: text("country_name"),
    location: text("location"),
    startDate: text("start_date").notNull(),
    endDate: text("end_date").notNull(),
    startTimeUtc: text("start_time_utc"),
    isStageRace: integer("is_stage_race", { mode: "boolean" })
      .notNull()
      .default(false),
    stageCount: integer("stage_count").notNull().default(1),
    distanceKm: real("distance_km"),
    elevationM: integer("elevation_m"),
    profileType: text("profile_type"),
    status: text("status").notNull().default("upcoming"),
    winnerName: text("winner_name"),
    winnerSlug: text("winner_slug"),
    winnerNationality: text("winner_nationality"),
    winnerTeam: text("winner_team"),
    officialWebsite: text("official_website"),
    liveTimingUrl: text("live_timing_url"),
    liveBlogUrl: text("live_blog_url"),
    startlistPdfUrl: text("startlist_pdf_url"),
    sourceUrlsJson: text("source_urls_json"),
    detailsHydratedAt: text("details_hydrated_at"),
    createdAt: text("created_at").notNull().default(NOW_ISO_SQL),
    updatedAt: text("updated_at").notNull().default(NOW_ISO_SQL),
  },
  (table) => [
    index("idx_races_start_date").on(table.startDate),
    index("idx_races_end_date").on(table.endDate),
    index("idx_races_season").on(table.season),
    index("idx_races_discipline").on(table.discipline),
    index("idx_races_series_slug").on(table.seriesSlug),
    index("idx_races_status").on(table.status),
  ]
);

// ---------------------------------------------------------------------------
// 2. stages
// ---------------------------------------------------------------------------
export const stages = sqliteTable(
  "stages",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    raceId: integer("race_id")
      .notNull()
      .references(() => races.id, { onDelete: "cascade" }),
    stageNumber: text("stage_number").notNull(),
    stageOrder: integer("stage_order").notNull().default(1),
    name: text("name").notNull(),
    date: text("date"),
    startTimeUtc: text("start_time_utc"),
    endTimeUtc: text("end_time_utc"),
    startLocation: text("start_location"),
    finishLocation: text("finish_location"),
    distanceKm: real("distance_km"),
    elevationM: integer("elevation_m"),
    profileType: text("profile_type"),
    profilePointsJson: text("profile_points_json"),
    status: text("status").notNull().default("upcoming"),
    winnerName: text("winner_name"),
    winnerSlug: text("winner_slug"),
    winnerTeam: text("winner_team"),
    sourceUrl: text("source_url"),
  },
  (table) => [index("idx_stages_race_order").on(table.raceId, table.stageOrder)]
);

// ---------------------------------------------------------------------------
// 3. teams
// ---------------------------------------------------------------------------
export const teams = sqliteTable(
  "teams",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    name: text("name").notNull(),
    code: text("code"),
    discipline: text("discipline").notNull().default("road"),
    gender: text("gender").notNull().default("men"),
    category: text("category"),
    countryCode: text("country_code"),
    season: integer("season"),
    uciRank: integer("uci_rank"),
    uciPoints: real("uci_points"),
    seasonWins: integer("season_wins").notNull().default(0),
    jerseyColor: text("jersey_color"),
    sourceUrlsJson: text("source_urls_json"),
    updatedAt: text("updated_at").notNull().default(NOW_ISO_SQL),
  },
  (table) => [
    index("idx_teams_name").on(table.name),
    index("idx_teams_discipline_rank").on(
      table.discipline,
      table.gender,
      table.uciRank
    ),
  ]
);

// ---------------------------------------------------------------------------
// 4. riders
// ---------------------------------------------------------------------------
export const riders = sqliteTable(
  "riders",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    slug: text("slug").notNull().unique(),
    fullName: text("full_name").notNull(),
    firstName: text("first_name"),
    lastName: text("last_name"),
    nationality: text("nationality"),
    gender: text("gender").notNull().default("men"),
    birthDate: text("birth_date"),
    birthPlace: text("birth_place"),
    heightCm: integer("height_cm"),
    weightKg: real("weight_kg"),
    teamId: integer("team_id").references(() => teams.id, {
      onDelete: "set null",
    }),
    teamName: text("team_name"),
    disciplines: text("disciplines").notNull().default("road"),
    specialty: text("specialty"),
    uciRoadRank: integer("uci_road_rank"),
    uciRoadPoints: real("uci_road_points"),
    uciCxRank: integer("uci_cx_rank"),
    uciCxPoints: real("uci_cx_points"),
    careerWins: integer("career_wins").notNull().default(0),
    palmaresJson: text("palmares_json"),
    upcomingProgramJson: text("upcoming_program_json"),
    sourceUrlsJson: text("source_urls_json"),
    detailsHydratedAt: text("details_hydrated_at"),
    updatedAt: text("updated_at").notNull().default(NOW_ISO_SQL),
  },
  (table) => [
    index("idx_riders_full_name").on(table.fullName),
    index("idx_riders_team_id").on(table.teamId),
    index("idx_riders_nationality").on(table.nationality),
    index("idx_riders_uci_road_rank").on(table.uciRoadRank),
    index("idx_riders_uci_cx_rank").on(table.uciCxRank),
  ]
);

// ---------------------------------------------------------------------------
// 5. raceResults
// ---------------------------------------------------------------------------
export const raceResults = sqliteTable(
  "race_results",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    raceId: integer("race_id")
      .notNull()
      .references(() => races.id, { onDelete: "cascade" }),
    stageId: integer("stage_id").references(() => stages.id, {
      onDelete: "cascade",
    }),
    classification: text("classification").notNull().default("result"),
    rank: integer("rank"),
    rankLabel: text("rank_label"),
    riderId: integer("rider_id").references(() => riders.id, {
      onDelete: "set null",
    }),
    riderName: text("rider_name").notNull(),
    riderSlug: text("rider_slug"),
    riderNationality: text("rider_nationality"),
    teamName: text("team_name"),
    teamSlug: text("team_slug"),
    timeText: text("time_text"),
    gapSeconds: integer("gap_seconds"),
    points: real("points"),
    uciPoints: real("uci_points"),
    age: integer("age"),
    source: text("source"),
  },
  (table) => [
    index("idx_race_results_race_class_rank").on(
      table.raceId,
      table.classification,
      table.rank
    ),
    index("idx_race_results_rider_id").on(table.riderId),
    index("idx_race_results_rider_slug").on(table.riderSlug),
    index("idx_race_results_stage_id").on(table.stageId),
  ]
);

// ---------------------------------------------------------------------------
// 6. startlistEntries
// ---------------------------------------------------------------------------
export const startlistEntries = sqliteTable(
  "startlist_entries",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    raceId: integer("race_id")
      .notNull()
      .references(() => races.id, { onDelete: "cascade" }),
    riderId: integer("rider_id").references(() => riders.id, {
      onDelete: "set null",
    }),
    riderName: text("rider_name").notNull(),
    riderSlug: text("rider_slug"),
    riderNationality: text("rider_nationality"),
    teamName: text("team_name"),
    teamSlug: text("team_slug"),
    bibNumber: text("bib_number"),
    isFavorite: integer("is_favorite").notNull().default(0),
    favoriteStars: integer("favorite_stars").notNull().default(0),
    status: text("status").default("confirmed"),
    source: text("source"),
  },
  (table) => [
    index("idx_startlist_race_id").on(table.raceId),
    index("idx_startlist_rider_slug").on(table.riderSlug),
  ]
);

// ---------------------------------------------------------------------------
// 7. raceHistory
// ---------------------------------------------------------------------------
export const raceHistory = sqliteTable(
  "race_history",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    seriesSlug: text("series_slug").notNull(),
    year: integer("year").notNull(),
    raceName: text("race_name").notNull(),
    winnerName: text("winner_name").notNull(),
    winnerSlug: text("winner_slug"),
    winnerNationality: text("winner_nationality"),
    winnerTeam: text("winner_team"),
    secondName: text("second_name"),
    thirdName: text("third_name"),
    source: text("source"),
  },
  (table) => [
    uniqueIndex("uq_race_history_series_year").on(table.seriesSlug, table.year),
  ]
);

// ---------------------------------------------------------------------------
// 8. tvBroadcasts
// ---------------------------------------------------------------------------
export const tvBroadcasts = sqliteTable(
  "tv_broadcasts",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    raceId: integer("race_id").references(() => races.id, {
      onDelete: "cascade",
    }),
    raceNameFallback: text("race_name_fallback"),
    stageId: integer("stage_id").references(() => stages.id, {
      onDelete: "set null",
    }),
    countryCode: text("country_code").notNull(),
    countryName: text("country_name"),
    broadcaster: text("broadcaster").notNull(),
    accessType: text("access_type").notNull().default("pay"),
    startTimeUtc: text("start_time_utc"),
    endTimeUtc: text("end_time_utc"),
    date: text("date").notNull(),
    streamUrl: text("stream_url"),
    guideUrl: text("guide_url"),
    notes: text("notes"),
    source: text("source").notNull().default("manual"),
    isManual: integer("is_manual").notNull().default(0),
    updatedAt: text("updated_at").notNull().default(NOW_ISO_SQL),
  },
  (table) => [
    index("idx_tv_broadcasts_date_country").on(table.date, table.countryCode),
    index("idx_tv_broadcasts_race_id").on(table.raceId),
  ]
);

// ---------------------------------------------------------------------------
// 9. uciRankings
// ---------------------------------------------------------------------------
export const uciRankings = sqliteTable(
  "uci_rankings",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    discipline: text("discipline").notNull().default("road"),
    gender: text("gender").notNull().default("men"),
    rankingType: text("ranking_type").notNull().default("individual"),
    rank: integer("rank").notNull(),
    prevRank: integer("prev_rank"),
    entityName: text("entity_name").notNull(),
    entitySlug: text("entity_slug"),
    nationality: text("nationality"),
    teamName: text("team_name"),
    points: real("points").notNull().default(0),
    snapshotDate: text("snapshot_date").notNull(),
    source: text("source"),
  },
  (table) => [
    index("idx_uci_rankings_lookup").on(
      table.discipline,
      table.gender,
      table.rankingType,
      table.rank
    ),
    index("idx_uci_rankings_snapshot").on(table.snapshotDate),
  ]
);

// ---------------------------------------------------------------------------
// 10. liveEvents
// ---------------------------------------------------------------------------
export const liveEvents = sqliteTable(
  "live_events",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    raceId: integer("race_id").references(() => races.id, {
      onDelete: "set null",
    }),
    slug: text("slug").notNull().unique(),
    raceName: text("race_name").notNull(),
    stageName: text("stage_name"),
    discipline: text("discipline").notNull().default("road"),
    gender: text("gender").notNull().default("men"),
    uciClass: text("uci_class"),
    date: text("date").notNull(),
    startTimeUtc: text("start_time_utc"),
    status: text("status").notNull().default("upcoming_today"),
    routeSummary: text("route_summary"),
    distanceKm: real("distance_km"),
    kmRemaining: real("km_remaining"),
    progressPct: real("progress_pct"),
    trackerLinksJson: text("tracker_links_json"),
    liveUpdatesJson: text("live_updates_json"),
    podiumJson: text("podium_json"),
    source: text("source"),
    updatedAt: text("updated_at").notNull().default(NOW_ISO_SQL),
  },
  (table) => [
    index("idx_live_events_status").on(table.status),
    index("idx_live_events_date").on(table.date),
    index("idx_live_events_race_id").on(table.raceId),
  ]
);

// ---------------------------------------------------------------------------
// 11. watchlistItems
// ---------------------------------------------------------------------------
export const watchlistItems = sqliteTable(
  "watchlist_items",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    entityType: text("entity_type").notNull(),
    entitySlug: text("entity_slug").notNull(),
    entityName: text("entity_name").notNull(),
    metaJson: text("meta_json"),
    createdAt: text("created_at").notNull().default(NOW_ISO_SQL),
  },
  (table) => [
    uniqueIndex("uq_watchlist_entity").on(table.entityType, table.entitySlug),
  ]
);

// ---------------------------------------------------------------------------
// 12. appPreferences
// ---------------------------------------------------------------------------
export const appPreferences = sqliteTable("app_preferences", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at").notNull().default(NOW_ISO_SQL),
});

// ---------------------------------------------------------------------------
// 13. syncRuns
// ---------------------------------------------------------------------------
export const syncRuns = sqliteTable(
  "sync_runs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    sourceKey: text("source_key").notNull(),
    scope: text("scope").notNull(),
    status: text("status").notNull().default("running"),
    startedAt: text("started_at").notNull().default(NOW_ISO_SQL),
    finishedAt: text("finished_at"),
    durationMs: integer("duration_ms"),
    recordsProcessed: integer("records_processed").notNull().default(0),
    recordsUpserted: integer("records_upserted").notNull().default(0),
    errorMessage: text("error_message"),
    detailsJson: text("details_json"),
  },
  (table) => [
    index("idx_sync_runs_source_started").on(table.sourceKey, table.startedAt),
  ]
);

// ---------------------------------------------------------------------------
// Drizzle Relations
// ---------------------------------------------------------------------------

export const racesRelations = relations(races, ({ many }) => ({
  stages: many(stages),
  results: many(raceResults),
  startlistEntries: many(startlistEntries),
  tvBroadcasts: many(tvBroadcasts),
  liveEvents: many(liveEvents),
}));

export const stagesRelations = relations(stages, ({ one, many }) => ({
  race: one(races, {
    fields: [stages.raceId],
    references: [races.id],
  }),
  results: many(raceResults),
  tvBroadcasts: many(tvBroadcasts),
}));

export const teamsRelations = relations(teams, ({ many }) => ({
  riders: many(riders),
}));

export const ridersRelations = relations(riders, ({ one, many }) => ({
  team: one(teams, {
    fields: [riders.teamId],
    references: [teams.id],
  }),
  results: many(raceResults),
  startlistEntries: many(startlistEntries),
}));

export const raceResultsRelations = relations(raceResults, ({ one }) => ({
  race: one(races, {
    fields: [raceResults.raceId],
    references: [races.id],
  }),
  stage: one(stages, {
    fields: [raceResults.stageId],
    references: [stages.id],
  }),
  rider: one(riders, {
    fields: [raceResults.riderId],
    references: [riders.id],
  }),
}));

export const startlistEntriesRelations = relations(
  startlistEntries,
  ({ one }) => ({
    race: one(races, {
      fields: [startlistEntries.raceId],
      references: [races.id],
    }),
    rider: one(riders, {
      fields: [startlistEntries.riderId],
      references: [riders.id],
    }),
  })
);

export const tvBroadcastsRelations = relations(tvBroadcasts, ({ one }) => ({
  race: one(races, {
    fields: [tvBroadcasts.raceId],
    references: [races.id],
  }),
  stage: one(stages, {
    fields: [tvBroadcasts.stageId],
    references: [stages.id],
  }),
}));

export const liveEventsRelations = relations(liveEvents, ({ one }) => ({
  race: one(races, {
    fields: [liveEvents.raceId],
    references: [races.id],
  }),
}));

// ---------------------------------------------------------------------------
// Inferred Table Row & Insert Types
// ---------------------------------------------------------------------------

export type RaceRow = typeof races.$inferSelect;
export type NewRaceRow = typeof races.$inferInsert;

export type StageRow = typeof stages.$inferSelect;
export type NewStageRow = typeof stages.$inferInsert;

export type TeamRow = typeof teams.$inferSelect;
export type NewTeamRow = typeof teams.$inferInsert;

export type RiderRow = typeof riders.$inferSelect;
export type NewRiderRow = typeof riders.$inferInsert;

export type RaceResultRow = typeof raceResults.$inferSelect;
export type NewRaceResultRow = typeof raceResults.$inferInsert;

export type StartlistEntryRow = typeof startlistEntries.$inferSelect;
export type NewStartlistEntryRow = typeof startlistEntries.$inferInsert;

export type RaceHistoryRow = typeof raceHistory.$inferSelect;
export type NewRaceHistoryRow = typeof raceHistory.$inferInsert;

export type TvBroadcastRow = typeof tvBroadcasts.$inferSelect;
export type NewTvBroadcastRow = typeof tvBroadcasts.$inferInsert;

export type UciRankingRow = typeof uciRankings.$inferSelect;
export type NewUciRankingRow = typeof uciRankings.$inferInsert;

export type LiveEventRow = typeof liveEvents.$inferSelect;
export type NewLiveEventRow = typeof liveEvents.$inferInsert;

export type WatchlistItemRow = typeof watchlistItems.$inferSelect;
export type NewWatchlistItemRow = typeof watchlistItems.$inferInsert;

export type AppPreferenceRow = typeof appPreferences.$inferSelect;
export type NewAppPreferenceRow = typeof appPreferences.$inferInsert;

export type SyncRunRow = typeof syncRuns.$inferSelect;
export type NewSyncRunRow = typeof syncRuns.$inferInsert;
