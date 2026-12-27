import {
  and,
  asc,
  count,
  desc,
  eq,
  gte,
  inArray,
  isNotNull,
  lte,
  ne,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import {
  addDaysIso,
  DEFAULT_TIMEZONE,
  getCountryName,
  getTodayIso,
  normalizeCountryCode,
  safeJsonParse,
  toSlug,
} from "@/lib/format";
import { normalizeLanguage } from "@/lib/i18n";
import type {
  AgeCategory,
  AppPreferences,
  CalendarFilters,
  CalendarResponseDto,
  ClassificationType,
  DashboardDataDto,
  DashboardFilters,
  DatabaseCounts,
  Discipline,
  EnrichedWatchlistItemDto,
  Gender,
  GlobalSearchResultDto,
  LiveEventDto,
  LiveEventStatus,
  LiveHubDataDto,
  LiveUpdateItem,
  PalmaresItem,
  PodiumEntry,
  ProfilePoint,
  RaceDetailDto,
  RaceDto,
  RaceHistoryDto,
  RaceResultDto,
  RaceStatus,
  RaceWithBroadcastsDto,
  RaceWithPodiumDto,
  RankingType,
  ResultsFilters,
  ResultsResponseDto,
  RiderDetailDto,
  RiderDto,
  RiderFilters,
  RiderResultWithRaceDto,
  RidersResponseDto,
  SourceHealthSummary,
  SourceUrlsMap,
  StageDto,
  StartlistEntryDto,
  SyncRunDto,
  SyncRunStatus,
  SyncStatusDto,
  TeamDetailDto,
  TeamDto,
  TeamFilters,
  TeamsResponseDto,
  ThemeMode,
  TrackerLink,
  TvAccessType,
  TvBroadcastDto,
  TvBroadcastInput,
  TvBroadcastUpdateInput,
  TvBroadcastWithRaceDto,
  TvScheduleFilters,
  TvScheduleResponseDto,
  UciRankingDto,
  UciRankingFilters,
  UciRankingsResponseDto,
  UpcomingProgramItem,
  WatchlistEntityType,
  WatchlistItemDto,
} from "@/lib/types";
import { DEFAULT_PREFERENCES_MAP, getDb, type AppDatabase } from "./index";
import {
  appPreferences,
  liveEvents,
  raceHistory,
  raceResults,
  races,
  riders,
  stages,
  startlistEntries,
  syncRuns,
  teams,
  tvBroadcasts,
  uciRankings,
  watchlistItems,
  type LiveEventRow,
  type RaceHistoryRow,
  type RaceResultRow,
  type RaceRow,
  type RiderRow,
  type StageRow,
  type StartlistEntryRow,
  type SyncRunRow,
  type TeamRow,
  type TvBroadcastRow,
  type UciRankingRow,
  type WatchlistItemRow,
} from "./schema";

// ---------------------------------------------------------------------------
// Internal helpers & row -> DTO mappers
// ---------------------------------------------------------------------------

const ALL_CLASSIFICATIONS: readonly ClassificationType[] = [
  "result",
  "stage",
  "gc",
  "points",
  "kom",
  "youth",
  "team",
];

function asDiscipline(val: string | null | undefined): Discipline {
  return val === "cyclocross" ? "cyclocross" : "road";
}

function asGender(val: string | null | undefined): Gender {
  if (val === "women" || val === "mixed") return val;
  return "men";
}

function asAgeCategory(val: string | null | undefined): AgeCategory {
  if (val === "u23" || val === "junior") return val;
  return "elite";
}

function asRaceStatus(val: string | null | undefined): RaceStatus {
  if (val === "live" || val === "finished" || val === "cancelled") return val;
  return "upcoming";
}

function asClassification(val: string | null | undefined): ClassificationType {
  if (
    val === "stage" ||
    val === "gc" ||
    val === "points" ||
    val === "kom" ||
    val === "youth" ||
    val === "team"
  ) {
    return val;
  }
  return "result";
}

function asTvAccessType(val: string | null | undefined): TvAccessType {
  if (val === "free" || val === "pay" || val === "stream" || val === "freemium") {
    return val;
  }
  return "pay";
}

function asRankingType(val: string | null | undefined): RankingType {
  if (val === "team" || val === "nation") return val;
  return "individual";
}

function asLiveStatus(val: string | null | undefined): LiveEventStatus {
  if (
    val === "live" ||
    val === "upcoming_today" ||
    val === "finished_today" ||
    val === "recent"
  ) {
    return val;
  }
  return "upcoming_today";
}

function asSyncStatus(val: string | null | undefined): SyncRunStatus {
  if (val === "success" || val === "partial" || val === "error") return val;
  return "running";
}

function asWatchlistType(val: string | null | undefined): WatchlistEntityType {
  if (val === "rider" || val === "team") return val;
  return "race";
}

function asThemeMode(val: string | null | undefined): ThemeMode {
  if (val === "light" || val === "dark") return val;
  return "system";
}

const ACCENT_REPLACEMENTS: ReadonlyArray<readonly [string, string]> = [
  ["č", "c"], ["Č", "c"], ["ć", "c"], ["Ć", "c"], ["ç", "c"], ["Ç", "c"],
  ["š", "s"], ["Š", "s"], ["ş", "s"], ["Ş", "s"], ["ș", "s"], ["Ș", "s"],
  ["ž", "z"], ["Ž", "z"], ["ź", "z"], ["Ź", "z"], ["ż", "z"], ["Ż", "z"],
  ["é", "e"], ["É", "e"], ["è", "e"], ["È", "e"], ["ê", "e"], ["Ê", "e"], ["ë", "e"], ["Ë", "e"], ["ě", "e"], ["Ě", "e"],
  ["á", "a"], ["Á", "a"], ["à", "a"], ["À", "a"], ["â", "a"], ["Â", "a"], ["ä", "a"], ["Ä", "a"], ["å", "a"], ["Å", "a"], ["ã", "a"], ["Ã", "a"], ["ă", "a"], ["Ă", "a"],
  ["ó", "o"], ["Ó", "o"], ["ò", "o"], ["Ò", "o"], ["ô", "o"], ["Ô", "o"], ["ö", "o"], ["Ö", "o"], ["ø", "o"], ["Ø", "o"], ["õ", "o"], ["Õ", "o"],
  ["ú", "u"], ["Ú", "u"], ["ù", "u"], ["Ù", "u"], ["û", "u"], ["Û", "u"], ["ü", "u"], ["Ü", "u"], ["ů", "u"], ["Ů", "u"],
  ["í", "i"], ["Í", "i"], ["ì", "i"], ["Ì", "i"], ["î", "i"], ["Î", "i"], ["ï", "i"], ["Ï", "i"],
  ["ñ", "n"], ["Ñ", "n"], ["ń", "n"], ["Ń", "n"],
  ["ł", "l"], ["Ł", "l"],
  ["đ", "d"], ["Đ", "d"],
  ["ř", "r"], ["Ř", "r"],
  ["ý", "y"], ["Ý", "y"], ["ÿ", "y"], ["Ÿ", "y"],
  ["ț", "t"], ["Ț", "t"],
  ["ğ", "g"], ["Ğ", "g"],
  ["ß", "ss"],
  ["æ", "ae"], ["Æ", "ae"],
  ["œ", "oe"], ["Œ", "oe"],
];

function escapeLike(raw: string): string {
  return raw.replace(/[\\%_]/g, "\\$&");
}

function likePattern(raw: string): string {
  return `%${escapeLike(raw.trim().toLowerCase())}%`;
}

function lowerLike(column: unknown, rawSearch: string): SQL {
  return sql`lower(${column}) LIKE ${likePattern(rawSearch)} ESCAPE '\\'`;
}

function normalizeSearchText(input: string): string {
  return toSlug(input).replace(/-/g, " ").trim();
}

function foldAccentSql(column: unknown): SQL {
  let expr = sql`lower(COALESCE(${column}, ''))`;
  for (const [from, to] of ACCENT_REPLACEMENTS) {
    expr = sql`replace(${expr}, ${from}, ${to})`;
  }
  return expr;
}

/**
 * Accent-insensitive search predicate for free-text columns.
 * Matches raw lowercase substring OR diacritic-folded ASCII substring.
 */
function textSearchMatch(column: unknown, rawSearch: string): SQL {
  const rawCond = lowerLike(column, rawSearch);
  const foldedQuery = normalizeSearchText(rawSearch);
  if (!foldedQuery) return rawCond;

  const foldedPattern = `%${foldedQuery
    .split(/\s+/)
    .filter(Boolean)
    .map(escapeLike)
    .join("%")}%`;

  const foldedCond = sql`${foldAccentSql(column)} LIKE ${foldedPattern} ESCAPE '\\'`;
  return or(rawCond, foldedCond) as SQL;
}

/**
 * Accent-insensitive search predicate for canonical ASCII slug columns.
 * Requires every slugified token in the query to appear in the slug.
 */
function slugSearchMatch(slugColumn: unknown, rawSearch: string): SQL {
  const slugified = toSlug(rawSearch);
  if (!slugified) {
    return lowerLike(slugColumn, rawSearch);
  }
  const tokens = slugified.split("-").filter(Boolean);
  if (tokens.length <= 1) {
    return sql`lower(${slugColumn}) LIKE ${`%${escapeLike(slugified)}%`} ESCAPE '\\'`;
  }
  const tokenConds = tokens.map(
    (token) =>
      sql`lower(${slugColumn}) LIKE ${`%${escapeLike(token)}%`} ESCAPE '\\'`
  );
  return and(...tokenConds) as SQL;
}

function clampLimit(limit: number | undefined, defaultVal: number, maxVal = 500): number {
  if (limit === undefined || Number.isNaN(limit)) return defaultVal;
  return Math.max(1, Math.min(Math.floor(limit), maxVal));
}

function clampOffset(offset: number | undefined): number {
  if (offset === undefined || Number.isNaN(offset)) return 0;
  return Math.max(0, Math.floor(offset));
}

function mapRaceRow(row: RaceRow): RaceDto {
  return {
    id: row.id,
    slug: row.slug,
    seriesSlug: row.seriesSlug,
    name: row.name,
    season: row.season,
    discipline: asDiscipline(row.discipline),
    gender: asGender(row.gender),
    ageCategory: asAgeCategory(row.ageCategory),
    uciClass: row.uciClass ?? null,
    countryCode: row.countryCode ?? null,
    countryName: row.countryName ?? null,
    location: row.location ?? null,
    startDate: row.startDate,
    endDate: row.endDate,
    startTimeUtc: row.startTimeUtc ?? null,
    isStageRace: Boolean(row.isStageRace),
    stageCount: row.stageCount ?? 1,
    distanceKm: row.distanceKm ?? null,
    elevationM: row.elevationM ?? null,
    profileType: row.profileType ?? null,
    status: asRaceStatus(row.status),
    winnerName: row.winnerName ?? null,
    winnerSlug: row.winnerSlug ?? null,
    winnerNationality: row.winnerNationality ?? null,
    winnerTeam: row.winnerTeam ?? null,
    officialWebsite: row.officialWebsite ?? null,
    liveTimingUrl: row.liveTimingUrl ?? null,
    liveBlogUrl: row.liveBlogUrl ?? null,
    startlistPdfUrl: row.startlistPdfUrl ?? null,
    sourceUrls: safeJsonParse<SourceUrlsMap>(row.sourceUrlsJson, {}),
    detailsHydratedAt: row.detailsHydratedAt ?? null,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapStageRow(row: StageRow): StageDto {
  return {
    id: row.id,
    raceId: row.raceId,
    stageNumber: row.stageNumber,
    stageOrder: row.stageOrder,
    name: row.name,
    date: row.date ?? null,
    startTimeUtc: row.startTimeUtc ?? null,
    endTimeUtc: row.endTimeUtc ?? null,
    startLocation: row.startLocation ?? null,
    finishLocation: row.finishLocation ?? null,
    distanceKm: row.distanceKm ?? null,
    elevationM: row.elevationM ?? null,
    profileType: row.profileType ?? null,
    profilePoints: safeJsonParse<ProfilePoint[]>(row.profilePointsJson, []),
    status: asRaceStatus(row.status),
    winnerName: row.winnerName ?? null,
    winnerSlug: row.winnerSlug ?? null,
    winnerTeam: row.winnerTeam ?? null,
    sourceUrl: row.sourceUrl ?? null,
  };
}

function mapTeamRow(row: TeamRow, rosterCount?: number): TeamDto {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    code: row.code ?? null,
    discipline: asDiscipline(row.discipline),
    gender: asGender(row.gender),
    category: row.category ?? null,
    countryCode: row.countryCode ?? null,
    season: row.season ?? null,
    uciRank: row.uciRank ?? null,
    uciPoints: row.uciPoints ?? null,
    seasonWins: row.seasonWins ?? 0,
    jerseyColor: row.jerseyColor ?? null,
    sourceUrls: safeJsonParse<SourceUrlsMap>(row.sourceUrlsJson, {}),
    updatedAt: row.updatedAt,
    ...(rosterCount !== undefined ? { rosterCount } : {}),
  };
}

function mapRiderRow(row: RiderRow, teamSlug?: string | null): RiderDto {
  const disciplines = (row.disciplines || "road")
    .split(",")
    .map((d) => d.trim().toLowerCase())
    .filter(Boolean);

  return {
    id: row.id,
    slug: row.slug,
    fullName: row.fullName,
    firstName: row.firstName ?? null,
    lastName: row.lastName ?? null,
    nationality: row.nationality ?? null,
    gender: asGender(row.gender),
    birthDate: row.birthDate ?? null,
    birthPlace: row.birthPlace ?? null,
    heightCm: row.heightCm ?? null,
    weightKg: row.weightKg ?? null,
    teamId: row.teamId ?? null,
    teamName: row.teamName ?? null,
    ...(teamSlug !== undefined ? { teamSlug } : {}),
    disciplines: disciplines.length > 0 ? disciplines : ["road"],
    specialty: row.specialty ?? null,
    uciRoadRank: row.uciRoadRank ?? null,
    uciRoadPoints: row.uciRoadPoints ?? null,
    uciCxRank: row.uciCxRank ?? null,
    uciCxPoints: row.uciCxPoints ?? null,
    careerWins: row.careerWins ?? 0,
    palmares: safeJsonParse<PalmaresItem[]>(row.palmaresJson, []),
    upcomingProgram: safeJsonParse<UpcomingProgramItem[]>(
      row.upcomingProgramJson,
      []
    ),
    sourceUrls: safeJsonParse<SourceUrlsMap>(row.sourceUrlsJson, {}),
    detailsHydratedAt: row.detailsHydratedAt ?? null,
    updatedAt: row.updatedAt,
  };
}

function mapRaceResultRow(row: RaceResultRow): RaceResultDto {
  return {
    id: row.id,
    raceId: row.raceId,
    stageId: row.stageId ?? null,
    classification: asClassification(row.classification),
    rank: row.rank ?? null,
    rankLabel: row.rankLabel ?? (row.rank !== null && row.rank !== undefined ? String(row.rank) : null),
    riderId: row.riderId ?? null,
    riderName: row.riderName,
    riderSlug: row.riderSlug ?? null,
    riderNationality: row.riderNationality ?? null,
    teamName: row.teamName ?? null,
    teamSlug: row.teamSlug ?? null,
    timeText: row.timeText ?? null,
    gapSeconds: row.gapSeconds ?? null,
    points: row.points ?? null,
    uciPoints: row.uciPoints ?? null,
    age: row.age ?? null,
    source: row.source ?? null,
  };
}

function mapStartlistRow(row: StartlistEntryRow): StartlistEntryDto {
  return {
    id: row.id,
    raceId: row.raceId,
    riderId: row.riderId ?? null,
    riderName: row.riderName,
    riderSlug: row.riderSlug ?? null,
    riderNationality: row.riderNationality ?? null,
    teamName: row.teamName ?? null,
    teamSlug: row.teamSlug ?? null,
    bibNumber: row.bibNumber ?? null,
    isFavorite: Boolean(row.isFavorite),
    favoriteStars: row.favoriteStars ?? 0,
    status: row.status ?? "confirmed",
    source: row.source ?? null,
  };
}

function mapRaceHistoryRow(row: RaceHistoryRow): RaceHistoryDto {
  return {
    id: row.id,
    seriesSlug: row.seriesSlug,
    year: row.year,
    raceName: row.raceName,
    winnerName: row.winnerName,
    winnerSlug: row.winnerSlug ?? null,
    winnerNationality: row.winnerNationality ?? null,
    winnerTeam: row.winnerTeam ?? null,
    secondName: row.secondName ?? null,
    thirdName: row.thirdName ?? null,
    source: row.source ?? null,
  };
}

function mapTvBroadcastRow(row: TvBroadcastRow): TvBroadcastDto {
  return {
    id: row.id,
    raceId: row.raceId ?? null,
    raceNameFallback: row.raceNameFallback ?? null,
    stageId: row.stageId ?? null,
    countryCode: row.countryCode,
    countryName: row.countryName ?? null,
    broadcaster: row.broadcaster,
    accessType: asTvAccessType(row.accessType),
    startTimeUtc: row.startTimeUtc ?? null,
    endTimeUtc: row.endTimeUtc ?? null,
    date: row.date,
    streamUrl: row.streamUrl ?? null,
    guideUrl: row.guideUrl ?? null,
    notes: row.notes ?? null,
    source: row.source,
    isManual: Boolean(row.isManual),
    updatedAt: row.updatedAt,
  };
}

function mapUciRankingRow(row: UciRankingRow): UciRankingDto {
  const rankDelta =
    row.prevRank !== null && row.prevRank !== undefined
      ? row.prevRank - row.rank
      : null;

  return {
    id: row.id,
    discipline: asDiscipline(row.discipline),
    gender: asGender(row.gender),
    rankingType: asRankingType(row.rankingType),
    rank: row.rank,
    prevRank: row.prevRank ?? null,
    rankDelta,
    entityName: row.entityName,
    entitySlug: row.entitySlug ?? null,
    nationality: row.nationality ?? null,
    teamName: row.teamName ?? null,
    points: row.points,
    snapshotDate: row.snapshotDate,
    source: row.source ?? null,
  };
}

function mapLiveEventRow(
  row: LiveEventRow,
  raceSlug: string | null = null,
  broadcasts?: TvBroadcastDto[]
): LiveEventDto {
  return {
    id: row.id,
    raceId: row.raceId ?? null,
    raceSlug,
    slug: row.slug,
    raceName: row.raceName,
    stageName: row.stageName ?? null,
    discipline: asDiscipline(row.discipline),
    gender: asGender(row.gender),
    uciClass: row.uciClass ?? null,
    date: row.date,
    startTimeUtc: row.startTimeUtc ?? null,
    status: asLiveStatus(row.status),
    routeSummary: row.routeSummary ?? null,
    distanceKm: row.distanceKm ?? null,
    kmRemaining: row.kmRemaining ?? null,
    progressPct: row.progressPct ?? null,
    trackerLinks: safeJsonParse<TrackerLink[]>(row.trackerLinksJson, []),
    liveUpdates: safeJsonParse<LiveUpdateItem[]>(row.liveUpdatesJson, []),
    podium: safeJsonParse<PodiumEntry[]>(row.podiumJson, []),
    ...(broadcasts !== undefined ? { broadcasts } : {}),
    source: row.source ?? null,
    updatedAt: row.updatedAt,
  };
}

function mapWatchlistRow(row: WatchlistItemRow): WatchlistItemDto {
  return {
    id: row.id,
    entityType: asWatchlistType(row.entityType),
    entitySlug: row.entitySlug,
    entityName: row.entityName,
    meta: safeJsonParse<Record<string, unknown>>(row.metaJson, {}),
    createdAt: row.createdAt,
  };
}

function mapSyncRunRow(row: SyncRunRow): SyncRunDto {
  return {
    id: row.id,
    sourceKey: row.sourceKey,
    scope: row.scope,
    status: asSyncStatus(row.status),
    startedAt: row.startedAt,
    finishedAt: row.finishedAt ?? null,
    durationMs: row.durationMs ?? null,
    recordsProcessed: row.recordsProcessed ?? 0,
    recordsUpserted: row.recordsUpserted ?? 0,
    errorMessage: row.errorMessage ?? null,
    details: safeJsonParse<Record<string, unknown>>(row.detailsJson, {}),
  };
}

function getMonthDateRange(season: number, month: number): {
  start: string;
  end: string;
} {
  const mm = String(month).padStart(2, "0");
  const lastDay = new Date(Date.UTC(season, month, 0)).getUTCDate();
  return {
    start: `${season}-${mm}-01`,
    end: `${season}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

function attachBroadcastsToRaces(
  database: AppDatabase,
  raceRows: RaceRow[],
  countryCode?: string,
  today?: string,
  next7?: string
): RaceWithBroadcastsDto[] {
  if (raceRows.length === 0) return [];
  const raceIds = raceRows.map((r) => r.id);
  const normalizedCountry = normalizeCountryCode(countryCode);

  const broadcastRows = database
    .select()
    .from(tvBroadcasts)
    .where(inArray(tvBroadcasts.raceId, raceIds))
    .orderBy(
      asc(tvBroadcasts.date),
      asc(tvBroadcasts.startTimeUtc),
      asc(tvBroadcasts.countryCode),
      asc(tvBroadcasts.broadcaster)
    )
    .all();

  const byRaceId = new Map<number, TvBroadcastDto[]>();
  for (const row of broadcastRows) {
    if (row.raceId === null) continue;
    const list = byRaceId.get(row.raceId) ?? [];
    list.push(mapTvBroadcastRow(row));
    byRaceId.set(row.raceId, list);
  }

  return raceRows.map((raceRow) => {
    const dto = mapRaceRow(raceRow);
    const allBroadcasts = byRaceId.get(raceRow.id) ?? [];
    const countryBroadcasts = normalizedCountry
      ? allBroadcasts.filter(
          (b) =>
            b.countryCode.toUpperCase() === normalizedCountry ||
            b.countryCode.toUpperCase() === "INT"
        )
      : allBroadcasts;

    const isToday = today
      ? raceRow.startDate <= today && raceRow.endDate >= today
      : undefined;
    const isNext7Days =
      today && next7
        ? raceRow.startDate <= next7 && raceRow.endDate >= today
        : undefined;

    return {
      ...dto,
      broadcasts: allBroadcasts,
      countryBroadcasts,
      ...(isToday !== undefined ? { isToday } : {}),
      ...(isNext7Days !== undefined ? { isNext7Days } : {}),
    };
  });
}

function attachPodiumsToRaces(
  database: AppDatabase,
  raceRows: RaceRow[]
): RaceWithPodiumDto[] {
  if (raceRows.length === 0) return [];
  const raceIds = raceRows.map((r) => r.id);

  const topResults = database
    .select()
    .from(raceResults)
    .where(
      and(
        inArray(raceResults.raceId, raceIds),
        isNotNull(raceResults.rank),
        lte(raceResults.rank, 3),
        sql`${raceResults.rank} >= 1`
      )
    )
    .orderBy(asc(raceResults.rank), asc(raceResults.id))
    .all();

  const byRace = new Map<number, RaceResultRow[]>();
  for (const row of topResults) {
    const list = byRace.get(row.raceId) ?? [];
    list.push(row);
    byRace.set(row.raceId, list);
  }

  return raceRows.map((raceRow) => {
    const dto = mapRaceRow(raceRow);
    const candidates = byRace.get(raceRow.id) ?? [];

    const preferredOrder: ClassificationType[] = raceRow.isStageRace
      ? ["gc", "result", "stage"]
      : ["result", "gc", "stage"];

    let chosen: RaceResultRow[] = [];
    for (const cls of preferredOrder) {
      const matching = candidates.filter((r) => r.classification === cls);
      if (matching.length > 0) {
        // Deduplicate by rank (e.g. if multiple stages exist, take final/first set)
        const byRank = new Map<number, RaceResultRow>();
        for (const m of matching) {
          if (m.rank !== null && !byRank.has(m.rank)) {
            byRank.set(m.rank, m);
          }
        }
        chosen = Array.from(byRank.values()).sort(
          (a, b) => (a.rank ?? 99) - (b.rank ?? 99)
        );
        break;
      }
    }

    let podium: PodiumEntry[] = chosen.slice(0, 3).map((r) => ({
      rank: r.rank ?? 1,
      riderName: r.riderName,
      riderSlug: r.riderSlug ?? null,
      riderNationality: r.riderNationality ?? null,
      teamName: r.teamName ?? null,
      teamSlug: r.teamSlug ?? null,
      timeText: r.timeText ?? null,
      gapSeconds: r.gapSeconds ?? null,
    }));

    if (podium.length === 0 && raceRow.winnerName) {
      podium = [
        {
          rank: 1,
          riderName: raceRow.winnerName,
          riderSlug: raceRow.winnerSlug ?? null,
          riderNationality: raceRow.winnerNationality ?? null,
          teamName: raceRow.winnerTeam ?? null,
          teamSlug: null,
          timeText: null,
          gapSeconds: 0,
        },
      ];
    }

    return {
      ...dto,
      podium,
    };
  });
}

function getDatabaseCounts(database: AppDatabase): DatabaseCounts {
  return {
    races: database.select({ c: count() }).from(races).get()?.c ?? 0,
    stages: database.select({ c: count() }).from(stages).get()?.c ?? 0,
    riders: database.select({ c: count() }).from(riders).get()?.c ?? 0,
    teams: database.select({ c: count() }).from(teams).get()?.c ?? 0,
    raceResults: database.select({ c: count() }).from(raceResults).get()?.c ?? 0,
    startlistEntries:
      database.select({ c: count() }).from(startlistEntries).get()?.c ?? 0,
    raceHistory: database.select({ c: count() }).from(raceHistory).get()?.c ?? 0,
    tvBroadcasts:
      database.select({ c: count() }).from(tvBroadcasts).get()?.c ?? 0,
    uciRankings: database.select({ c: count() }).from(uciRankings).get()?.c ?? 0,
    liveEvents: database.select({ c: count() }).from(liveEvents).get()?.c ?? 0,
    watchlistItems:
      database.select({ c: count() }).from(watchlistItems).get()?.c ?? 0,
  };
}

// ---------------------------------------------------------------------------
// Preferences
// ---------------------------------------------------------------------------

export function getPreferences(database: AppDatabase = getDb()): AppPreferences {
  const rows = database.select().from(appPreferences).all();
  const map = new Map<string, string>(Object.entries(DEFAULT_PREFERENCES_MAP));
  for (const row of rows) {
    map.set(row.key, row.value);
  }

  const parsedInterval = Number(map.get("syncIntervalHours") ?? "6");
  const syncIntervalHours =
    Number.isFinite(parsedInterval) && parsedInterval >= 1
      ? Math.min(168, Math.round(parsedInterval))
      : 6;

  return {
    language: normalizeLanguage(map.get("language")),
    theme: asThemeMode(map.get("theme")),
    defaultTvCountry:
      normalizeCountryCode(map.get("defaultTvCountry")) ?? "DE",
    timezone: map.get("timezone")?.trim() || DEFAULT_TIMEZONE,
    syncIntervalHours,
  };
}

export function updatePreferences(
  partial: Partial<AppPreferences>,
  database: AppDatabase = getDb()
): AppPreferences {
  const now = new Date().toISOString();
  const updates: Array<[string, string]> = [];

  if (partial.language !== undefined) {
    updates.push(["language", normalizeLanguage(partial.language)]);
  }
  if (partial.theme !== undefined) {
    updates.push(["theme", asThemeMode(partial.theme)]);
  }
  if (partial.defaultTvCountry !== undefined) {
    const cc = normalizeCountryCode(partial.defaultTvCountry) ?? "DE";
    updates.push(["defaultTvCountry", cc]);
  }
  if (partial.timezone !== undefined && partial.timezone.trim()) {
    updates.push(["timezone", partial.timezone.trim()]);
  }
  if (partial.syncIntervalHours !== undefined) {
    const hrs = Number(partial.syncIntervalHours);
    if (Number.isFinite(hrs)) {
      const clamped = Math.max(1, Math.min(168, Math.round(hrs)));
      updates.push(["syncIntervalHours", String(clamped)]);
    }
  }

  if (updates.length > 0) {
    database.transaction((tx) => {
      for (const [key, value] of updates) {
        tx.insert(appPreferences)
          .values({ key, value, updatedAt: now })
          .onConflictDoUpdate({
            target: appPreferences.key,
            set: { value, updatedAt: now },
          })
          .run();
      }
    });
  }

  return getPreferences(database);
}

// ---------------------------------------------------------------------------
// Watchlist
// ---------------------------------------------------------------------------

export function getWatchlist(
  database: AppDatabase = getDb()
): WatchlistItemDto[] {
  const rows = database
    .select()
    .from(watchlistItems)
    .orderBy(desc(watchlistItems.createdAt), desc(watchlistItems.id))
    .all();
  return rows.map(mapWatchlistRow);
}

export function isInWatchlist(
  entityType: WatchlistEntityType,
  entitySlug: string,
  database: AppDatabase = getDb()
): boolean {
  const row = database
    .select({ id: watchlistItems.id })
    .from(watchlistItems)
    .where(
      and(
        eq(watchlistItems.entityType, entityType),
        eq(watchlistItems.entitySlug, entitySlug)
      )
    )
    .get();
  return Boolean(row);
}

export function addWatchlistItem(
  input: {
    entityType: WatchlistEntityType;
    entitySlug: string;
    entityName: string;
    meta?: Record<string, unknown>;
  },
  database: AppDatabase = getDb()
): WatchlistItemDto {
  const now = new Date().toISOString();
  const metaJson = input.meta ? JSON.stringify(input.meta) : null;

  database
    .insert(watchlistItems)
    .values({
      entityType: input.entityType,
      entitySlug: input.entitySlug,
      entityName: input.entityName,
      metaJson,
      createdAt: now,
    })
    .onConflictDoUpdate({
      target: [watchlistItems.entityType, watchlistItems.entitySlug],
      set: {
        entityName: input.entityName,
        ...(metaJson !== null ? { metaJson } : {}),
      },
    })
    .run();

  const saved = database
    .select()
    .from(watchlistItems)
    .where(
      and(
        eq(watchlistItems.entityType, input.entityType),
        eq(watchlistItems.entitySlug, input.entitySlug)
      )
    )
    .get();

  if (!saved) {
    throw new Error("Failed to persist watchlist item");
  }
  return mapWatchlistRow(saved);
}

export function removeWatchlistItem(
  entityType: WatchlistEntityType,
  entitySlug: string,
  database: AppDatabase = getDb()
): boolean {
  const deleted = database
    .delete(watchlistItems)
    .where(
      and(
        eq(watchlistItems.entityType, entityType),
        eq(watchlistItems.entitySlug, entitySlug)
      )
    )
    .returning({ id: watchlistItems.id })
    .all();
  return deleted.length > 0;
}

export function getEnrichedWatchlist(
  database: AppDatabase = getDb(),
  countryCode?: string
): EnrichedWatchlistItemDto[] {
  const prefs = getPreferences(database);
  const tvCountry = normalizeCountryCode(countryCode) ?? prefs.defaultTvCountry;
  const today = getTodayIso(prefs.timezone);
  const items = getWatchlist(database);

  if (items.length === 0) return [];

  const raceSlugs = items
    .filter((i) => i.entityType === "race")
    .map((i) => i.entitySlug);
  const riderSlugs = items
    .filter((i) => i.entityType === "rider")
    .map((i) => i.entitySlug);
  const teamSlugs = items
    .filter((i) => i.entityType === "team")
    .map((i) => i.entitySlug);

  // Batch fetch watched races + broadcasts
  const raceMap = new Map<string, RaceWithBroadcastsDto>();
  if (raceSlugs.length > 0) {
    const rRows = database
      .select()
      .from(races)
      .where(inArray(races.slug, raceSlugs))
      .all();
    const enrichedRaces = attachBroadcastsToRaces(
      database,
      rRows,
      tvCountry,
      today,
      addDaysIso(today, 7)
    );
    for (const r of enrichedRaces) {
      raceMap.set(r.slug, r);
    }
  }

  // Batch fetch watched riders
  const riderMap = new Map<string, RiderDto>();
  if (riderSlugs.length > 0) {
    const rdRows = database
      .select()
      .from(riders)
      .where(inArray(riders.slug, riderSlugs))
      .all();
    for (const rd of rdRows) {
      riderMap.set(rd.slug, mapRiderRow(rd));
    }
  }

  // Batch fetch watched teams
  const teamMap = new Map<string, TeamDto>();
  if (teamSlugs.length > 0) {
    const tRows = database
      .select()
      .from(teams)
      .where(inArray(teams.slug, teamSlugs))
      .all();
    for (const t of tRows) {
      teamMap.set(t.slug, mapTeamRow(t));
    }
  }

  return items.map((item) => {
    if (item.entityType === "race") {
      const race = raceMap.get(item.entitySlug) ?? null;
      return {
        ...item,
        race,
        upcomingRaces: race && race.endDate >= today ? [race] : [],
        recentResults: [],
      };
    }

    if (item.entityType === "rider") {
      const rider = riderMap.get(item.entitySlug) ?? null;

      // Upcoming races from startlists
      const slRows = database
        .select({ race: races })
        .from(startlistEntries)
        .innerJoin(races, eq(startlistEntries.raceId, races.id))
        .where(
          and(
            rider
              ? or(
                  eq(startlistEntries.riderId, rider.id),
                  eq(startlistEntries.riderSlug, item.entitySlug)
                )
              : eq(startlistEntries.riderSlug, item.entitySlug),
            gte(races.endDate, today)
          )
        )
        .orderBy(asc(races.startDate))
        .limit(5)
        .all();

      // Recent results
      const resRows = database
        .select({
          result: raceResults,
          race: races,
          stage: stages,
        })
        .from(raceResults)
        .innerJoin(races, eq(raceResults.raceId, races.id))
        .leftJoin(stages, eq(raceResults.stageId, stages.id))
        .where(
          rider
            ? or(
                eq(raceResults.riderId, rider.id),
                eq(raceResults.riderSlug, item.entitySlug)
              )
            : eq(raceResults.riderSlug, item.entitySlug)
        )
        .orderBy(desc(races.endDate), asc(raceResults.rank))
        .limit(5)
        .all();

      const seenRaceIds = new Set<number>();
      const upcomingRaces: RaceDto[] = [];
      for (const row of slRows) {
        if (!seenRaceIds.has(row.race.id)) {
          seenRaceIds.add(row.race.id);
          upcomingRaces.push(mapRaceRow(row.race));
        }
      }

      const recentResults: RiderResultWithRaceDto[] = resRows.map((row) => ({
        ...mapRaceResultRow(row.result),
        raceSlug: row.race.slug,
        raceName: row.race.name,
        raceDate: row.stage?.date ?? row.race.endDate,
        raceSeason: row.race.season,
        raceDiscipline: asDiscipline(row.race.discipline),
        raceUciClass: row.race.uciClass ?? null,
        raceCountryCode: row.race.countryCode ?? null,
        stageName: row.stage?.name ?? null,
        stageNumber: row.stage?.stageNumber ?? null,
      }));

      return {
        ...item,
        rider,
        upcomingRaces,
        recentResults,
      };
    }

    // Team watchlist item
    const team = teamMap.get(item.entitySlug) ?? null;
    const teamConditions = team
      ? or(
          eq(startlistEntries.teamSlug, team.slug),
          eq(startlistEntries.teamName, team.name)
        )
      : eq(startlistEntries.teamSlug, item.entitySlug);

    const teamStartlists = database
      .select({ race: races })
      .from(startlistEntries)
      .innerJoin(races, eq(startlistEntries.raceId, races.id))
      .where(and(teamConditions, gte(races.endDate, today)))
      .orderBy(asc(races.startDate))
      .limit(10)
      .all();

    const seenTeamRaces = new Set<number>();
    const upcomingRaces: RaceDto[] = [];
    for (const row of teamStartlists) {
      if (!seenTeamRaces.has(row.race.id)) {
        seenTeamRaces.add(row.race.id);
        upcomingRaces.push(mapRaceRow(row.race));
        if (upcomingRaces.length >= 5) break;
      }
    }

    const teamResCond = team
      ? or(eq(raceResults.teamSlug, team.slug), eq(raceResults.teamName, team.name))
      : eq(raceResults.teamSlug, item.entitySlug);

    const teamResRows = database
      .select({
        result: raceResults,
        race: races,
        stage: stages,
      })
      .from(raceResults)
      .innerJoin(races, eq(raceResults.raceId, races.id))
      .leftJoin(stages, eq(raceResults.stageId, stages.id))
      .where(and(teamResCond, lte(raceResults.rank, 5)))
      .orderBy(desc(races.endDate), asc(raceResults.rank))
      .limit(5)
      .all();

    const recentResults: RiderResultWithRaceDto[] = teamResRows.map((row) => ({
      ...mapRaceResultRow(row.result),
      raceSlug: row.race.slug,
      raceName: row.race.name,
      raceDate: row.stage?.date ?? row.race.endDate,
      raceSeason: row.race.season,
      raceDiscipline: asDiscipline(row.race.discipline),
      raceUciClass: row.race.uciClass ?? null,
      raceCountryCode: row.race.countryCode ?? null,
      stageName: row.stage?.name ?? null,
      stageNumber: row.stage?.stageNumber ?? null,
    }));

    return {
      ...item,
      team,
      upcomingRaces,
      recentResults,
    };
  });
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

function getTopUciLeaderboard(
  database: AppDatabase,
  discipline: Discipline,
  gender: Gender,
  limit = 5
): UciRankingDto[] {
  const latest = database
    .select({ maxDate: sql<string | null>`MAX(${uciRankings.snapshotDate})` })
    .from(uciRankings)
    .where(
      and(
        eq(uciRankings.discipline, discipline),
        eq(uciRankings.gender, gender),
        eq(uciRankings.rankingType, "individual")
      )
    )
    .get();

  if (!latest?.maxDate) return [];

  const rows = database
    .select()
    .from(uciRankings)
    .where(
      and(
        eq(uciRankings.discipline, discipline),
        eq(uciRankings.gender, gender),
        eq(uciRankings.rankingType, "individual"),
        eq(uciRankings.snapshotDate, latest.maxDate)
      )
    )
    .orderBy(asc(uciRankings.rank))
    .limit(limit)
    .all();

  return rows.map(mapUciRankingRow);
}

export function getDashboardData(
  opts: DashboardFilters = {},
  database: AppDatabase = getDb()
): DashboardDataDto {
  const prefs = getPreferences(database);
  const countryCode =
    normalizeCountryCode(opts.countryCode) ?? prefs.defaultTvCountry;
  const timezone = prefs.timezone;
  const today = getTodayIso(timezone);
  const next7 = addDaysIso(today, 7);
  const next14 = addDaysIso(today, 14);

  // Common race filters
  const baseRaceConditions: SQL[] = [];
  if (opts.discipline && opts.discipline !== "all") {
    baseRaceConditions.push(eq(races.discipline, opts.discipline));
  }
  if (opts.gender && opts.gender !== "all") {
    baseRaceConditions.push(eq(races.gender, opts.gender));
  }

  // 1. Upcoming & today races (next 14 days, prioritizing live & today + next 7 days)
  const upcomingConds: SQL[] = [
    ...baseRaceConditions,
    ne(races.status, "cancelled"),
    ne(races.status, "finished"),
    gte(races.endDate, today),
    lte(races.startDate, next14),
  ];

  let upcomingRows = database
    .select()
    .from(races)
    .where(and(...upcomingConds))
    .orderBy(
      sql`CASE WHEN ${races.status} = 'live' THEN 0 WHEN ${races.startDate} <= ${today} AND ${races.endDate} >= ${today} THEN 1 WHEN ${races.startDate} <= ${next7} THEN 2 ELSE 3 END ASC`,
      asc(races.startDate),
      asc(races.endDate),
      asc(races.name)
    )
    .limit(24)
    .all();

  // If fewer than 6 races in the 14-day window, top up with subsequent upcoming races
  if (upcomingRows.length < 6) {
    const extraConds: SQL[] = [
      ...baseRaceConditions,
      ne(races.status, "cancelled"),
      ne(races.status, "finished"),
      gte(races.endDate, today),
    ];
    if (upcomingRows.length > 0) {
      const existingIds = upcomingRows.map((r) => r.id);
      extraConds.push(sql`${races.id} NOT IN (${sql.join(existingIds, sql`, `)})`);
    }
    const extra = database
      .select()
      .from(races)
      .where(and(...extraConds))
      .orderBy(asc(races.startDate), asc(races.name))
      .limit(12 - upcomingRows.length)
      .all();
    upcomingRows = [...upcomingRows, ...extra];
  }

  const upcomingRaces = attachBroadcastsToRaces(
    database,
    upcomingRows,
    countryCode,
    today,
    next7
  );

  // 2. Latest finished races with top-3 podiums
  const finishedConds: SQL[] = [
    ...baseRaceConditions,
    or(
      eq(races.status, "finished"),
      and(
        sql`${races.endDate} < ${today}`,
        ne(races.status, "cancelled"),
        isNotNull(races.winnerName)
      )
    ) as SQL,
  ];

  const finishedRows = database
    .select()
    .from(races)
    .where(and(...finishedConds))
    .orderBy(desc(races.endDate), desc(races.startDate), desc(races.id))
    .limit(12)
    .all();

  const latestResults = attachPodiumsToRaces(database, finishedRows);

  // 3. Pinned watchlist enriched
  const watchlist = getEnrichedWatchlist(database, countryCode);

  // 4. Top UCI rankings across Road Men/Women & CX Men/Women
  const topRankings = {
    roadMen: getTopUciLeaderboard(database, "road", "men", 5),
    roadWomen: getTopUciLeaderboard(database, "road", "women", 5),
    cxMen: getTopUciLeaderboard(database, "cyclocross", "men", 5),
    cxWomen: getTopUciLeaderboard(database, "cyclocross", "women", 5),
  };

  // 5. TV highlights for selected country (today..next7)
  const tvSchedule = getTvSchedule(
    {
      countryCode,
      discipline: opts.discipline,
      gender: opts.gender,
      fromDate: today,
      toDate: next7,
      limit: 12,
    },
    database
  );

  // 6. Live events & count
  const liveEventRows = database
    .select({
      event: liveEvents,
      raceSlug: races.slug,
    })
    .from(liveEvents)
    .leftJoin(races, eq(liveEvents.raceId, races.id))
    .where(
      or(
        eq(liveEvents.status, "live"),
        eq(liveEvents.status, "upcoming_today")
      )
    )
    .orderBy(
      sql`CASE WHEN ${liveEvents.status} = 'live' THEN 0 ELSE 1 END ASC`,
      asc(liveEvents.startTimeUtc)
    )
    .limit(8)
    .all();

  const livePreview = liveEventRows.map((row) =>
    mapLiveEventRow(row.event, row.raceSlug ?? null)
  );

  const activeLiveEventCount =
    database
      .select({ c: count() })
      .from(liveEvents)
      .where(eq(liveEvents.status, "live"))
      .get()?.c ?? 0;

  const activeLiveRaceCount =
    database
      .select({ c: count() })
      .from(races)
      .where(eq(races.status, "live"))
      .get()?.c ?? 0;

  const liveCount = Math.max(activeLiveEventCount, activeLiveRaceCount);

  // 7. Last sync summary
  const latestRun = database
    .select()
    .from(syncRuns)
    .orderBy(desc(syncRuns.startedAt), desc(syncRuns.id))
    .limit(1)
    .get();

  const runningCount =
    database
      .select({ c: count() })
      .from(syncRuns)
      .where(eq(syncRuns.status, "running"))
      .get()?.c ?? 0;

  const counts = getDatabaseCounts(database);

  return {
    today,
    countryCode,
    timezone,
    upcomingRaces,
    latestResults,
    watchlist,
    topRankings,
    tvHighlights: tvSchedule.items,
    liveCount,
    livePreview,
    lastSync: {
      lastSyncAt: latestRun?.finishedAt ?? latestRun?.startedAt ?? null,
      isRunning: runningCount > 0,
      lastStatus: latestRun ? asSyncStatus(latestRun.status) : "never",
      counts,
    },
  };
}

// ---------------------------------------------------------------------------
// Calendar
// ---------------------------------------------------------------------------

export function getCalendarRaces(
  filters: CalendarFilters = {},
  database: AppDatabase = getDb()
): CalendarResponseDto {
  const prefs = getPreferences(database);
  const limit = clampLimit(filters.limit, 100, 500);
  const offset = clampOffset(filters.offset);
  const tvCountry =
    normalizeCountryCode(filters.tvCountry) ?? prefs.defaultTvCountry;

  const conds: SQL[] = [];

  if (filters.season !== undefined && Number.isFinite(filters.season)) {
    conds.push(eq(races.season, filters.season));
  }

  if (
    filters.month !== undefined &&
    Number.isFinite(filters.month) &&
    filters.month >= 1 &&
    filters.month <= 12
  ) {
    if (filters.season !== undefined && Number.isFinite(filters.season)) {
      const { start, end } = getMonthDateRange(filters.season, filters.month);
      conds.push(lte(races.startDate, end));
      conds.push(gte(races.endDate, start));
    } else {
      const m = Math.floor(filters.month);
      conds.push(
        sql`(CAST(substr(${races.startDate}, 6, 2) AS INTEGER) = ${m} OR CAST(substr(${races.endDate}, 6, 2) AS INTEGER) = ${m})`
      );
    }
  }

  if (filters.discipline && filters.discipline !== "all") {
    conds.push(eq(races.discipline, filters.discipline));
  }
  if (filters.gender && filters.gender !== "all") {
    conds.push(eq(races.gender, filters.gender));
  }
  if (filters.ageCategory && filters.ageCategory !== "all") {
    conds.push(eq(races.ageCategory, filters.ageCategory));
  }
  if (filters.uciClass && filters.uciClass !== "all") {
    conds.push(eq(races.uciClass, filters.uciClass));
  }
  if (filters.countryCode && filters.countryCode !== "all") {
    const cc = normalizeCountryCode(filters.countryCode);
    if (cc) {
      conds.push(eq(races.countryCode, cc));
    }
  }
  if (filters.status && filters.status !== "all") {
    conds.push(eq(races.status, filters.status));
  }
  if (filters.fromDate) {
    conds.push(gte(races.endDate, filters.fromDate));
  }
  if (filters.toDate) {
    conds.push(lte(races.startDate, filters.toDate));
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    conds.push(
      or(
        textSearchMatch(races.name, q),
        slugSearchMatch(races.slug, q),
        slugSearchMatch(races.seriesSlug, q),
        textSearchMatch(races.location, q),
        textSearchMatch(races.countryName, q),
        lowerLike(races.uciClass, q),
        textSearchMatch(races.winnerName, q),
        slugSearchMatch(races.winnerSlug, q)
      ) as SQL
    );
  }

  if (filters.tvOnly) {
    const tvConds: SQL[] = [isNotNull(tvBroadcasts.raceId)];
    if (filters.tvCountry && filters.tvCountry !== "all") {
      const cc = normalizeCountryCode(filters.tvCountry);
      if (cc) {
        tvConds.push(
          or(
            eq(tvBroadcasts.countryCode, cc),
            eq(tvBroadcasts.countryCode, "INT")
          ) as SQL
        );
      }
    }
    const matchingTvRows = database
      .selectDistinct({ raceId: tvBroadcasts.raceId })
      .from(tvBroadcasts)
      .where(and(...tvConds))
      .all();

    const tvRaceIds = matchingTvRows
      .map((r) => r.raceId)
      .filter((id): id is number => id !== null);

    if (tvRaceIds.length === 0) {
      return { items: [], total: 0, limit, offset };
    }
    conds.push(inArray(races.id, tvRaceIds));
  }

  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const total =
    database.select({ c: count() }).from(races).where(whereClause).get()?.c ?? 0;

  const raceRows = database
    .select()
    .from(races)
    .where(whereClause)
    .orderBy(asc(races.startDate), asc(races.endDate), asc(races.name))
    .limit(limit)
    .offset(offset)
    .all();

  const today = getTodayIso(prefs.timezone);
  const items = attachBroadcastsToRaces(
    database,
    raceRows,
    tvCountry,
    today,
    addDaysIso(today, 7)
  );

  return { items, total, limit, offset };
}

// ---------------------------------------------------------------------------
// Results Archive
// ---------------------------------------------------------------------------

export function getResultsRaces(
  filters: ResultsFilters = {},
  database: AppDatabase = getDb()
): ResultsResponseDto {
  const prefs = getPreferences(database);
  const today = getTodayIso(prefs.timezone);
  const limit = clampLimit(filters.limit, 50, 200);
  const offset = clampOffset(filters.offset);

  const conds: SQL[] = [
    or(
      eq(races.status, "finished"),
      and(
        sql`${races.endDate} < ${today}`,
        ne(races.status, "cancelled")
      )
    ) as SQL,
  ];

  if (filters.season !== undefined && Number.isFinite(filters.season)) {
    conds.push(eq(races.season, filters.season));
  }
  if (
    filters.month !== undefined &&
    Number.isFinite(filters.month) &&
    filters.month >= 1 &&
    filters.month <= 12
  ) {
    if (filters.season !== undefined && Number.isFinite(filters.season)) {
      const { start, end } = getMonthDateRange(filters.season, filters.month);
      conds.push(lte(races.startDate, end));
      conds.push(gte(races.endDate, start));
    } else {
      const m = Math.floor(filters.month);
      conds.push(
        sql`CAST(substr(${races.endDate}, 6, 2) AS INTEGER) = ${m}`
      );
    }
  }
  if (filters.discipline && filters.discipline !== "all") {
    conds.push(eq(races.discipline, filters.discipline));
  }
  if (filters.gender && filters.gender !== "all") {
    conds.push(eq(races.gender, filters.gender));
  }
  if (filters.ageCategory && filters.ageCategory !== "all") {
    conds.push(eq(races.ageCategory, filters.ageCategory));
  }
  if (filters.uciClass && filters.uciClass !== "all") {
    conds.push(eq(races.uciClass, filters.uciClass));
  }
  if (filters.countryCode && filters.countryCode !== "all") {
    const cc = normalizeCountryCode(filters.countryCode);
    if (cc) {
      conds.push(eq(races.countryCode, cc));
    }
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    conds.push(
      or(
        textSearchMatch(races.name, q),
        slugSearchMatch(races.slug, q),
        slugSearchMatch(races.seriesSlug, q),
        textSearchMatch(races.winnerName, q),
        slugSearchMatch(races.winnerSlug, q),
        textSearchMatch(races.winnerTeam, q),
        textSearchMatch(races.location, q),
        textSearchMatch(races.countryName, q)
      ) as SQL
    );
  }

  const whereClause = and(...conds);

  const total =
    database.select({ c: count() }).from(races).where(whereClause).get()?.c ?? 0;

  const raceRows = database
    .select()
    .from(races)
    .where(whereClause)
    .orderBy(desc(races.endDate), desc(races.startDate), desc(races.id))
    .limit(limit)
    .offset(offset)
    .all();

  const items = attachPodiumsToRaces(database, raceRows);

  return { items, total, limit, offset };
}

// ---------------------------------------------------------------------------
// Race Detail
// ---------------------------------------------------------------------------

export function getRaceDetailBySlug(
  slug: string,
  database: AppDatabase = getDb()
): RaceDetailDto | null {
  const raceRow = database
    .select()
    .from(races)
    .where(eq(races.slug, slug))
    .get();

  if (!raceRow) return null;

  const stageRows = database
    .select()
    .from(stages)
    .where(eq(stages.raceId, raceRow.id))
    .orderBy(asc(stages.stageOrder), asc(stages.id))
    .all();

  const resultRows = database
    .select()
    .from(raceResults)
    .where(eq(raceResults.raceId, raceRow.id))
    .orderBy(
      asc(raceResults.classification),
      sql`CASE WHEN ${raceResults.rank} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(raceResults.rank),
      asc(raceResults.id)
    )
    .all();

  const startlistRows = database
    .select()
    .from(startlistEntries)
    .where(eq(startlistEntries.raceId, raceRow.id))
    .orderBy(
      asc(startlistEntries.teamName),
      sql`CASE WHEN ${startlistEntries.bibNumber} IS NULL THEN 1 ELSE 0 END ASC`,
      sql`CAST(${startlistEntries.bibNumber} AS INTEGER) ASC`,
      asc(startlistEntries.riderName)
    )
    .all();

  const historyRows = database
    .select()
    .from(raceHistory)
    .where(eq(raceHistory.seriesSlug, raceRow.seriesSlug))
    .orderBy(desc(raceHistory.year))
    .all();

  const tvRows = database
    .select()
    .from(tvBroadcasts)
    .where(eq(tvBroadcasts.raceId, raceRow.id))
    .orderBy(
      asc(tvBroadcasts.date),
      asc(tvBroadcasts.startTimeUtc),
      asc(tvBroadcasts.countryCode),
      asc(tvBroadcasts.broadcaster)
    )
    .all();

  const liveEventRow = database
    .select()
    .from(liveEvents)
    .where(
      or(eq(liveEvents.raceId, raceRow.id), eq(liveEvents.slug, raceRow.slug))
    )
    .orderBy(desc(liveEvents.updatedAt))
    .limit(1)
    .get();

  const results = resultRows.map(mapRaceResultRow);

  const resultsByClassification: Record<ClassificationType, RaceResultDto[]> = {
    result: [],
    stage: [],
    gc: [],
    points: [],
    kom: [],
    youth: [],
    team: [],
  };

  const stageResultsByStageId: Record<number, RaceResultDto[]> = {};

  for (const res of results) {
    resultsByClassification[res.classification].push(res);
    if (res.stageId !== null) {
      if (!stageResultsByStageId[res.stageId]) {
        stageResultsByStageId[res.stageId] = [];
      }
      stageResultsByStageId[res.stageId].push(res);
    }
  }

  const availableClassifications = ALL_CLASSIFICATIONS.filter(
    (cls) => resultsByClassification[cls].length > 0
  );

  const startlist = startlistRows.map(mapStartlistRow);
  const favorites = startlist
    .filter((entry) => entry.isFavorite || entry.favoriteStars > 0)
    .sort((a, b) => {
      if (b.favoriteStars !== a.favoriteStars) {
        return b.favoriteStars - a.favoriteStars;
      }
      return a.riderName.localeCompare(b.riderName);
    });

  const tvBroadcastDtos = tvRows.map(mapTvBroadcastRow);

  return {
    race: mapRaceRow(raceRow),
    stages: stageRows.map(mapStageRow),
    results,
    resultsByClassification,
    stageResultsByStageId,
    availableClassifications,
    startlist,
    favorites,
    history: historyRows.map(mapRaceHistoryRow),
    tvBroadcasts: tvBroadcastDtos,
    liveEvent: liveEventRow
      ? mapLiveEventRow(liveEventRow, raceRow.slug, tvBroadcastDtos)
      : null,
    isWatchlisted: isInWatchlist("race", raceRow.slug, database),
  };
}

// ---------------------------------------------------------------------------
// TV Schedule & Manual Broadcast CRUD
// ---------------------------------------------------------------------------

export function getTvSchedule(
  filters: TvScheduleFilters = {},
  database: AppDatabase = getDb()
): TvScheduleResponseDto {
  const prefs = getPreferences(database);
  const today = getTodayIso(prefs.timezone);
  const limit = clampLimit(filters.limit, 150, 500);
  const offset = clampOffset(filters.offset);

  const conds: SQL[] = [];

  if (filters.countryCode && filters.countryCode !== "all") {
    const cc = normalizeCountryCode(filters.countryCode);
    if (cc) {
      conds.push(eq(tvBroadcasts.countryCode, cc));
    }
  }
  if (filters.accessType && filters.accessType !== "all") {
    conds.push(eq(tvBroadcasts.accessType, filters.accessType));
  }
  if (filters.discipline && filters.discipline !== "all") {
    conds.push(eq(races.discipline, filters.discipline));
  }
  if (filters.gender && filters.gender !== "all") {
    conds.push(eq(races.gender, filters.gender));
  }
  if (filters.raceId !== undefined && Number.isFinite(filters.raceId)) {
    conds.push(eq(tvBroadcasts.raceId, filters.raceId));
  }
  if (filters.fromDate) {
    conds.push(gte(tvBroadcasts.date, filters.fromDate));
  } else if (!filters.includePast && !filters.raceId) {
    conds.push(gte(tvBroadcasts.date, today));
  }
  if (filters.toDate) {
    conds.push(lte(tvBroadcasts.date, filters.toDate));
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    conds.push(
      or(
        textSearchMatch(tvBroadcasts.broadcaster, q),
        textSearchMatch(tvBroadcasts.raceNameFallback, q),
        textSearchMatch(tvBroadcasts.notes, q),
        textSearchMatch(tvBroadcasts.countryName, q),
        textSearchMatch(races.name, q),
        slugSearchMatch(races.slug, q),
        slugSearchMatch(races.seriesSlug, q)
      ) as SQL
    );
  }

  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const total =
    database
      .select({ c: count() })
      .from(tvBroadcasts)
      .leftJoin(races, eq(tvBroadcasts.raceId, races.id))
      .where(whereClause)
      .get()?.c ?? 0;

  const rows = database
    .select({
      broadcast: tvBroadcasts,
      race: races,
      stage: stages,
    })
    .from(tvBroadcasts)
    .leftJoin(races, eq(tvBroadcasts.raceId, races.id))
    .leftJoin(stages, eq(tvBroadcasts.stageId, stages.id))
    .where(whereClause)
    .orderBy(
      asc(tvBroadcasts.date),
      sql`CASE WHEN ${tvBroadcasts.startTimeUtc} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(tvBroadcasts.startTimeUtc),
      asc(tvBroadcasts.countryCode),
      asc(tvBroadcasts.broadcaster)
    )
    .limit(limit)
    .offset(offset)
    .all();

  const items: TvBroadcastWithRaceDto[] = rows.map((r) => ({
    ...mapTvBroadcastRow(r.broadcast),
    raceSlug: r.race?.slug ?? null,
    raceName: r.race?.name ?? r.broadcast.raceNameFallback ?? "Unbekanntes Rennen",
    discipline: r.race ? asDiscipline(r.race.discipline) : null,
    gender: r.race ? asGender(r.race.gender) : null,
    uciClass: r.race?.uciClass ?? null,
    raceCountryCode: r.race?.countryCode ?? null,
    raceStatus: r.race ? asRaceStatus(r.race.status) : null,
    stageName: r.stage?.name ?? null,
    stageNumber: r.stage?.stageNumber ?? null,
  }));

  // Available countries & broadcasters across all broadcasts (for filter pickers)
  const countryAgg = database
    .select({
      code: tvBroadcasts.countryCode,
      countryName: sql<string | null>`MAX(${tvBroadcasts.countryName})`,
      c: count(),
    })
    .from(tvBroadcasts)
    .groupBy(tvBroadcasts.countryCode)
    .orderBy(desc(count()), asc(tvBroadcasts.countryCode))
    .all();

  const broadcasterAgg = database
    .select({
      name: tvBroadcasts.broadcaster,
      c: count(),
    })
    .from(tvBroadcasts)
    .groupBy(tvBroadcasts.broadcaster)
    .orderBy(desc(count()), asc(tvBroadcasts.broadcaster))
    .limit(100)
    .all();

  const validIsoCountryRe = /^[A-Z]{2,3}$/;
  const mergedCountries = new Map<
    string,
    { code: string; name: string; count: number }
  >();
  for (const row of countryAgg) {
    const code = (row.code ?? "").trim().toUpperCase();
    if (!code || !validIsoCountryRe.test(code)) {
      continue;
    }
    const existing = mergedCountries.get(code);
    const cleanedRowName =
      row.countryName && !/^\d+$/.test(row.countryName.trim())
        ? row.countryName.trim()
        : "";
    const resolvedName =
      getCountryName(code, prefs.language) || cleanedRowName || code;

    if (existing) {
      existing.count += row.c;
    } else {
      mergedCountries.set(code, {
        code,
        name: resolvedName,
        count: row.c,
      });
    }
  }

  const availableCountries = Array.from(mergedCountries.values()).sort(
    (a, b) => b.count - a.count || a.code.localeCompare(b.code)
  );

  return {
    items,
    total,
    availableCountries,
    availableBroadcasters: broadcasterAgg.map((row) => ({
      name: row.name,
      count: row.c,
    })),
  };
}

export function createManualTvBroadcast(
  input: TvBroadcastInput,
  database: AppDatabase = getDb()
): TvBroadcastDto {
  const now = new Date().toISOString();
  const countryCode = normalizeCountryCode(input.countryCode) ?? "DE";
  const countryName =
    input.countryName?.trim() || getCountryName(countryCode, "de") || countryCode;

  const inserted = database
    .insert(tvBroadcasts)
    .values({
      raceId: input.raceId ?? null,
      raceNameFallback: input.raceNameFallback?.trim() || null,
      stageId: input.stageId ?? null,
      countryCode,
      countryName,
      broadcaster: input.broadcaster.trim(),
      accessType: asTvAccessType(input.accessType),
      startTimeUtc: input.startTimeUtc?.trim() || null,
      endTimeUtc: input.endTimeUtc?.trim() || null,
      date: input.date.trim(),
      streamUrl: input.streamUrl?.trim() || null,
      guideUrl: input.guideUrl?.trim() || null,
      notes: input.notes?.trim() || null,
      source: input.source?.trim() || "manual",
      isManual: 1,
      updatedAt: now,
    })
    .returning()
    .get();

  return mapTvBroadcastRow(inserted);
}

export function updateTvBroadcast(
  id: number,
  input: TvBroadcastUpdateInput,
  database: AppDatabase = getDb()
): TvBroadcastDto | null {
  const existing = database
    .select()
    .from(tvBroadcasts)
    .where(eq(tvBroadcasts.id, id))
    .get();

  if (!existing) return null;

  const nextCountryCode =
    input.countryCode !== undefined
      ? normalizeCountryCode(input.countryCode) ?? existing.countryCode
      : existing.countryCode;

  const nextCountryName =
    input.countryName !== undefined
      ? input.countryName?.trim() || getCountryName(nextCountryCode, "de")
      : input.countryCode !== undefined
        ? getCountryName(nextCountryCode, "de")
        : existing.countryName;

  const updated = database
    .update(tvBroadcasts)
    .set({
      raceId: input.raceId !== undefined ? input.raceId : existing.raceId,
      raceNameFallback:
        input.raceNameFallback !== undefined
          ? input.raceNameFallback?.trim() || null
          : existing.raceNameFallback,
      stageId: input.stageId !== undefined ? input.stageId : existing.stageId,
      countryCode: nextCountryCode,
      countryName: nextCountryName,
      broadcaster:
        input.broadcaster !== undefined
          ? input.broadcaster.trim()
          : existing.broadcaster,
      accessType:
        input.accessType !== undefined
          ? asTvAccessType(input.accessType)
          : existing.accessType,
      startTimeUtc:
        input.startTimeUtc !== undefined
          ? input.startTimeUtc?.trim() || null
          : existing.startTimeUtc,
      endTimeUtc:
        input.endTimeUtc !== undefined
          ? input.endTimeUtc?.trim() || null
          : existing.endTimeUtc,
      date: input.date !== undefined ? input.date.trim() : existing.date,
      streamUrl:
        input.streamUrl !== undefined
          ? input.streamUrl?.trim() || null
          : existing.streamUrl,
      guideUrl:
        input.guideUrl !== undefined
          ? input.guideUrl?.trim() || null
          : existing.guideUrl,
      notes:
        input.notes !== undefined
          ? input.notes?.trim() || null
          : existing.notes,
      // Always mark UI edits as manual so automated sync preserves user customizations.
      isManual: 1,
      updatedAt: new Date().toISOString(),
    })
    .where(eq(tvBroadcasts.id, id))
    .returning()
    .get();

  return updated ? mapTvBroadcastRow(updated) : null;
}

export function deleteTvBroadcast(
  id: number,
  database: AppDatabase = getDb()
): boolean {
  const deleted = database
    .delete(tvBroadcasts)
    .where(eq(tvBroadcasts.id, id))
    .returning({ id: tvBroadcasts.id })
    .all();
  return deleted.length > 0;
}

// ---------------------------------------------------------------------------
// Riders
// ---------------------------------------------------------------------------

export function getRiders(
  filters: RiderFilters = {},
  database: AppDatabase = getDb()
): RidersResponseDto {
  const limit = clampLimit(filters.limit, 50, 200);
  const offset = clampOffset(filters.offset);

  const conds: SQL[] = [];

  if (filters.discipline && filters.discipline !== "all") {
    conds.push(lowerLike(riders.disciplines, filters.discipline));
  }
  if (filters.gender && filters.gender !== "all") {
    conds.push(eq(riders.gender, filters.gender));
  }
  if (filters.nationality && filters.nationality !== "all") {
    const cc = normalizeCountryCode(filters.nationality);
    if (cc) {
      conds.push(eq(riders.nationality, cc));
    }
  }
  if (filters.teamSlug && filters.teamSlug.trim()) {
    const teamRow = database
      .select({ id: teams.id, name: teams.name })
      .from(teams)
      .where(eq(teams.slug, filters.teamSlug.trim()))
      .get();
    if (teamRow) {
      conds.push(
        or(
          eq(riders.teamId, teamRow.id),
          eq(riders.teamName, teamRow.name)
        ) as SQL
      );
    } else {
      return { items: [], total: 0, limit, offset };
    }
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    conds.push(
      or(
        textSearchMatch(riders.fullName, q),
        slugSearchMatch(riders.slug, q),
        textSearchMatch(riders.teamName, q),
        lowerLike(riders.nationality, q),
        textSearchMatch(riders.specialty, q)
      ) as SQL
    );
  }

  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const total =
    database.select({ c: count() }).from(riders).where(whereClause).get()?.c ??
    0;

  const isCxOrder = filters.discipline === "cyclocross";
  const rows = database
    .select({
      rider: riders,
      teamSlug: teams.slug,
    })
    .from(riders)
    .leftJoin(teams, eq(riders.teamId, teams.id))
    .where(whereClause)
    .orderBy(
      isCxOrder
        ? sql`CASE WHEN ${riders.uciCxRank} IS NULL THEN 1 ELSE 0 END ASC`
        : sql`CASE WHEN ${riders.uciRoadRank} IS NULL THEN 1 ELSE 0 END ASC`,
      isCxOrder ? asc(riders.uciCxRank) : asc(riders.uciRoadRank),
      desc(riders.careerWins),
      asc(riders.fullName)
    )
    .limit(limit)
    .offset(offset)
    .all();

  // Compute DB-backed careerWins fallback for riders whose careerWins is 0/null
  const zeroWinRows = rows.filter((r) => (r.rider.careerWins ?? 0) === 0);
  const fallbackWinsBySlug = new Map<string, number>();

  if (zeroWinRows.length > 0) {
    const zeroIds = zeroWinRows.map((r) => r.rider.id);
    const zeroSlugs = zeroWinRows.map((r) => r.rider.slug);
    const idToSlug = new Map<number, string>(
      zeroWinRows.map((r) => [r.rider.id, r.rider.slug])
    );

    const winRows = database
      .select({
        riderId: raceResults.riderId,
        riderSlug: raceResults.riderSlug,
        raceId: raceResults.raceId,
        stageId: raceResults.stageId,
      })
      .from(raceResults)
      .where(
        and(
          eq(raceResults.rank, 1),
          inArray(raceResults.classification, ["result", "stage", "gc"]),
          or(
            inArray(raceResults.riderId, zeroIds),
            inArray(raceResults.riderSlug, zeroSlugs)
          )
        )
      )
      .all();

    const wonRaceRows = database
      .select({
        raceId: races.id,
        winnerSlug: races.winnerSlug,
      })
      .from(races)
      .where(inArray(races.winnerSlug, zeroSlugs))
      .all();

    const winKeysBySlug = new Map<string, Set<string>>();
    for (const w of winRows) {
      const targetSlug =
        (w.riderId !== null ? idToSlug.get(w.riderId) : undefined) ??
        w.riderSlug ??
        null;
      if (!targetSlug) continue;
      let set = winKeysBySlug.get(targetSlug);
      if (!set) {
        set = new Set<string>();
        winKeysBySlug.set(targetSlug, set);
      }
      set.add(`${w.raceId}:${w.stageId ?? 0}`);
    }
    for (const wr of wonRaceRows) {
      if (!wr.winnerSlug) continue;
      let set = winKeysBySlug.get(wr.winnerSlug);
      if (!set) {
        set = new Set<string>();
        winKeysBySlug.set(wr.winnerSlug, set);
      }
      set.add(`${wr.raceId}:0`);
    }
    for (const [s, set] of winKeysBySlug.entries()) {
      fallbackWinsBySlug.set(s, set.size);
    }
  }

  return {
    items: rows.map((r) => {
      const dto = mapRiderRow(r.rider, r.teamSlug ?? null);
      const fallback = fallbackWinsBySlug.get(dto.slug) ?? 0;
      if (fallback > dto.careerWins) {
        dto.careerWins = fallback;
      }
      return dto;
    }),
    total,
    limit,
    offset,
  };
}

export function getRiderDetailBySlug(
  slug: string,
  database: AppDatabase = getDb()
): RiderDetailDto | null {
  const riderRow = database
    .select()
    .from(riders)
    .where(eq(riders.slug, slug))
    .get();

  if (!riderRow) return null;

  const teamRow = riderRow.teamId
    ? database.select().from(teams).where(eq(teams.id, riderRow.teamId)).get()
    : undefined;

  const prefs = getPreferences(database);
  const today = getTodayIso(prefs.timezone);

  const resultRows = database
    .select({
      result: raceResults,
      race: races,
      stage: stages,
    })
    .from(raceResults)
    .innerJoin(races, eq(raceResults.raceId, races.id))
    .leftJoin(stages, eq(raceResults.stageId, stages.id))
    .where(
      or(
        eq(raceResults.riderId, riderRow.id),
        eq(raceResults.riderSlug, riderRow.slug)
      )
    )
    .orderBy(
      sql`COALESCE(${stages.date}, ${races.endDate}) DESC`,
      desc(races.endDate),
      sql`CASE ${raceResults.classification} WHEN 'gc' THEN 0 WHEN 'result' THEN 1 WHEN 'stage' THEN 2 WHEN 'points' THEN 3 WHEN 'kom' THEN 4 WHEN 'youth' THEN 5 ELSE 6 END ASC`,
      sql`CASE WHEN ${raceResults.rank} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(raceResults.rank)
    )
    .limit(100)
    .all();

  const results: RiderResultWithRaceDto[] = resultRows.map((row) => ({
    ...mapRaceResultRow(row.result),
    raceSlug: row.race.slug,
    raceName: row.race.name,
    raceDate: row.stage?.date ?? row.race.endDate,
    raceSeason: row.race.season,
    raceDiscipline: asDiscipline(row.race.discipline),
    raceUciClass: row.race.uciClass ?? null,
    raceCountryCode: row.race.countryCode ?? null,
    stageName: row.stage?.name ?? null,
    stageNumber: row.stage?.stageNumber ?? null,
  }));

  // Compute fallback careerWins from distinct race/stage victories if not yet hydrated
  const riderDto = mapRiderRow(riderRow, teamRow?.slug ?? null);
  if ((riderDto.careerWins ?? 0) === 0) {
    const winResultRows = database
      .select({
        raceId: raceResults.raceId,
        stageId: raceResults.stageId,
      })
      .from(raceResults)
      .where(
        and(
          eq(raceResults.rank, 1),
          inArray(raceResults.classification, ["result", "stage", "gc"]),
          or(
            eq(raceResults.riderId, riderRow.id),
            eq(raceResults.riderSlug, riderRow.slug)
          )
        )
      )
      .all();

    const wonRaceRows = database
      .select({ raceId: races.id })
      .from(races)
      .where(eq(races.winnerSlug, riderRow.slug))
      .all();

    const distinctWinKeys = new Set<string>();
    for (const w of winResultRows) {
      distinctWinKeys.add(`${w.raceId}:${w.stageId ?? 0}`);
    }
    for (const wr of wonRaceRows) {
      distinctWinKeys.add(`${wr.raceId}:0`);
    }

    riderDto.careerWins = Math.max(riderDto.careerWins ?? 0, distinctWinKeys.size);
  }

  const upcomingRows = database
    .select({ race: races })
    .from(startlistEntries)
    .innerJoin(races, eq(startlistEntries.raceId, races.id))
    .where(
      and(
        or(
          eq(startlistEntries.riderId, riderRow.id),
          eq(startlistEntries.riderSlug, riderRow.slug)
        ),
        gte(races.endDate, today)
      )
    )
    .orderBy(asc(races.startDate))
    .limit(20)
    .all();

  const seenRaceIds = new Set<number>();
  const upcomingRaces: RaceDto[] = [];
  for (const row of upcomingRows) {
    if (!seenRaceIds.has(row.race.id)) {
      seenRaceIds.add(row.race.id);
      upcomingRaces.push(mapRaceRow(row.race));
    }
  }

  return {
    rider: riderDto,
    team: teamRow ? mapTeamRow(teamRow) : null,
    results,
    upcomingRaces,
    isWatchlisted: isInWatchlist("rider", riderRow.slug, database),
  };
}

// ---------------------------------------------------------------------------
// Teams
// ---------------------------------------------------------------------------

export function getTeams(
  filters: TeamFilters = {},
  database: AppDatabase = getDb()
): TeamsResponseDto {
  const limit = clampLimit(filters.limit, 50, 200);
  const offset = clampOffset(filters.offset);

  const conds: SQL[] = [];

  if (filters.discipline && filters.discipline !== "all") {
    conds.push(eq(teams.discipline, filters.discipline));
  }
  if (filters.gender && filters.gender !== "all") {
    conds.push(eq(teams.gender, filters.gender));
  }
  if (filters.category && filters.category !== "all") {
    conds.push(eq(teams.category, filters.category));
  }
  if (filters.countryCode && filters.countryCode !== "all") {
    const cc = normalizeCountryCode(filters.countryCode);
    if (cc) {
      conds.push(eq(teams.countryCode, cc));
    }
  }
  if (filters.season !== undefined && Number.isFinite(filters.season)) {
    conds.push(eq(teams.season, filters.season));
  }
  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    conds.push(
      or(
        textSearchMatch(teams.name, q),
        slugSearchMatch(teams.slug, q),
        lowerLike(teams.code, q),
        lowerLike(teams.countryCode, q)
      ) as SQL
    );
  }

  const whereClause = conds.length > 0 ? and(...conds) : undefined;

  const total =
    database.select({ c: count() }).from(teams).where(whereClause).get()?.c ?? 0;

  const teamRows = database
    .select()
    .from(teams)
    .where(whereClause)
    .orderBy(
      sql`CASE WHEN ${teams.uciRank} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(teams.uciRank),
      desc(teams.uciPoints),
      asc(teams.name)
    )
    .limit(limit)
    .offset(offset)
    .all();

  const teamIds = teamRows.map((t) => t.id);
  const rosterCounts = new Map<number, number>();
  if (teamIds.length > 0) {
    const agg = database
      .select({
        teamId: riders.teamId,
        c: count(),
      })
      .from(riders)
      .where(inArray(riders.teamId, teamIds))
      .groupBy(riders.teamId)
      .all();
    for (const row of agg) {
      if (row.teamId !== null) {
        rosterCounts.set(row.teamId, row.c);
      }
    }
  }

  return {
    items: teamRows.map((t) => mapTeamRow(t, rosterCounts.get(t.id) ?? 0)),
    total,
    limit,
    offset,
  };
}

export function getTeamDetailBySlug(
  slug: string,
  database: AppDatabase = getDb()
): TeamDetailDto | null {
  const teamRow = database
    .select()
    .from(teams)
    .where(eq(teams.slug, slug))
    .get();

  if (!teamRow) return null;

  const prefs = getPreferences(database);
  const today = getTodayIso(prefs.timezone);

  const rosterRows = database
    .select()
    .from(riders)
    .where(eq(riders.teamId, teamRow.id))
    .orderBy(
      sql`CASE WHEN ${riders.uciRoadRank} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(riders.uciRoadRank),
      asc(riders.fullName)
    )
    .all();

  const winRows = database
    .select({
      result: raceResults,
      race: races,
      stage: stages,
    })
    .from(raceResults)
    .innerJoin(races, eq(raceResults.raceId, races.id))
    .leftJoin(stages, eq(raceResults.stageId, stages.id))
    .where(
      and(
        eq(raceResults.rank, 1),
        or(
          eq(raceResults.teamSlug, teamRow.slug),
          eq(raceResults.teamName, teamRow.name)
        )
      )
    )
    .orderBy(desc(races.endDate), desc(raceResults.id))
    .limit(30)
    .all();

  const recentWins: RiderResultWithRaceDto[] = winRows.map((row) => ({
    ...mapRaceResultRow(row.result),
    raceSlug: row.race.slug,
    raceName: row.race.name,
    raceDate: row.stage?.date ?? row.race.endDate,
    raceSeason: row.race.season,
    raceDiscipline: asDiscipline(row.race.discipline),
    raceUciClass: row.race.uciClass ?? null,
    raceCountryCode: row.race.countryCode ?? null,
    stageName: row.stage?.name ?? null,
    stageNumber: row.stage?.stageNumber ?? null,
  }));

  const upcomingRows = database
    .select({ race: races })
    .from(startlistEntries)
    .innerJoin(races, eq(startlistEntries.raceId, races.id))
    .where(
      and(
        or(
          eq(startlistEntries.teamSlug, teamRow.slug),
          eq(startlistEntries.teamName, teamRow.name)
        ),
        gte(races.endDate, today)
      )
    )
    .orderBy(asc(races.startDate))
    .limit(40)
    .all();

  const seenRaceIds = new Set<number>();
  const upcomingRaces: RaceDto[] = [];
  for (const row of upcomingRows) {
    if (!seenRaceIds.has(row.race.id)) {
      seenRaceIds.add(row.race.id);
      upcomingRaces.push(mapRaceRow(row.race));
      if (upcomingRaces.length >= 15) break;
    }
  }

  return {
    team: mapTeamRow(teamRow, rosterRows.length),
    roster: rosterRows.map((r) => mapRiderRow(r, teamRow.slug)),
    recentWins,
    upcomingRaces,
    isWatchlisted: isInWatchlist("team", teamRow.slug, database),
  };
}

// ---------------------------------------------------------------------------
// UCI Rankings
// ---------------------------------------------------------------------------

export function getUciRankings(
  filters: UciRankingFilters = {},
  database: AppDatabase = getDb()
): UciRankingsResponseDto {
  const discipline = asDiscipline(filters.discipline ?? "road");
  const gender = asGender(filters.gender ?? "men");
  const rankingType = asRankingType(filters.rankingType ?? "individual");
  const limit = clampLimit(filters.limit, 100, 500);
  const offset = clampOffset(filters.offset);

  const latest = database
    .select({ maxDate: sql<string | null>`MAX(${uciRankings.snapshotDate})` })
    .from(uciRankings)
    .where(
      and(
        eq(uciRankings.discipline, discipline),
        eq(uciRankings.gender, gender),
        eq(uciRankings.rankingType, rankingType)
      )
    )
    .get();

  const snapshotDate = latest?.maxDate ?? null;
  if (!snapshotDate) {
    return {
      items: [],
      total: 0,
      snapshotDate: null,
      discipline,
      gender,
      rankingType,
    };
  }

  const conds: SQL[] = [
    eq(uciRankings.discipline, discipline),
    eq(uciRankings.gender, gender),
    eq(uciRankings.rankingType, rankingType),
    eq(uciRankings.snapshotDate, snapshotDate),
  ];

  if (filters.search && filters.search.trim()) {
    const q = filters.search.trim();
    conds.push(
      or(
        textSearchMatch(uciRankings.entityName, q),
        slugSearchMatch(uciRankings.entitySlug, q),
        textSearchMatch(uciRankings.teamName, q),
        lowerLike(uciRankings.nationality, q)
      ) as SQL
    );
  }

  const whereClause = and(...conds);

  const total =
    database
      .select({ c: count() })
      .from(uciRankings)
      .where(whereClause)
      .get()?.c ?? 0;

  const rows = database
    .select()
    .from(uciRankings)
    .where(whereClause)
    .orderBy(asc(uciRankings.rank), desc(uciRankings.points))
    .limit(limit)
    .offset(offset)
    .all();

  return {
    items: rows.map(mapUciRankingRow),
    total,
    snapshotDate,
    discipline,
    gender,
    rankingType,
  };
}

// ---------------------------------------------------------------------------
// Live Hub
// ---------------------------------------------------------------------------

export function getLiveHubData(database: AppDatabase = getDb()): LiveHubDataDto {
  const prefs = getPreferences(database);
  const today = getTodayIso(prefs.timezone);
  const tomorrow = addDaysIso(today, 1);

  const eventRows = database
    .select({
      event: liveEvents,
      raceSlug: races.slug,
    })
    .from(liveEvents)
    .leftJoin(races, eq(liveEvents.raceId, races.id))
    .orderBy(
      sql`CASE ${liveEvents.status} WHEN 'live' THEN 0 WHEN 'upcoming_today' THEN 1 WHEN 'finished_today' THEN 2 ELSE 3 END ASC`,
      desc(liveEvents.date),
      desc(liveEvents.updatedAt)
    )
    .limit(60)
    .all();

  // Batch fetch TV broadcasts for linked live events
  const eventRaceIds = eventRows
    .map((r) => r.event.raceId)
    .filter((id): id is number => id !== null);
  const tvByRace = new Map<number, TvBroadcastDto[]>();
  if (eventRaceIds.length > 0) {
    const tvRows = database
      .select()
      .from(tvBroadcasts)
      .where(inArray(tvBroadcasts.raceId, eventRaceIds))
      .orderBy(asc(tvBroadcasts.startTimeUtc), asc(tvBroadcasts.countryCode))
      .all();
    for (const row of tvRows) {
      if (row.raceId === null) continue;
      const list = tvByRace.get(row.raceId) ?? [];
      list.push(mapTvBroadcastRow(row));
      tvByRace.set(row.raceId, list);
    }
  }

  const mappedEvents = eventRows.map((row) =>
    mapLiveEventRow(
      row.event,
      row.raceSlug ?? null,
      row.event.raceId ? (tvByRace.get(row.event.raceId) ?? []) : []
    )
  );

  const liveNow = mappedEvents.filter((e) => e.status === "live");
  const startingToday = mappedEvents.filter(
    (e) => e.status === "upcoming_today"
  );
  const finishedToday = mappedEvents.filter(
    (e) => e.status === "finished_today"
  );
  const recentEvents = mappedEvents.filter((e) => e.status === "recent");

  // Races scheduled for today & tomorrow
  const todayRaceRows = database
    .select()
    .from(races)
    .where(
      and(
        ne(races.status, "cancelled"),
        lte(races.startDate, today),
        gte(races.endDate, today)
      )
    )
    .orderBy(
      sql`CASE WHEN ${races.status} = 'live' THEN 0 ELSE 1 END ASC`,
      asc(races.startTimeUtc),
      asc(races.name)
    )
    .limit(40)
    .all();

  const tomorrowRaceRows = database
    .select()
    .from(races)
    .where(
      and(
        ne(races.status, "cancelled"),
        lte(races.startDate, tomorrow),
        gte(races.endDate, tomorrow)
      )
    )
    .orderBy(asc(races.startTimeUtc), asc(races.name))
    .limit(40)
    .all();

  const todayRaces = attachBroadcastsToRaces(
    database,
    todayRaceRows,
    prefs.defaultTvCountry,
    today,
    addDaysIso(today, 7)
  );
  const tomorrowRaces = attachBroadcastsToRaces(
    database,
    tomorrowRaceRows,
    prefs.defaultTvCountry,
    today,
    addDaysIso(today, 7)
  );

  const liveRaceCount = todayRaces.filter((r) => r.status === "live").length;

  return {
    today,
    tomorrow,
    liveNow,
    startingToday,
    finishedToday,
    recentEvents,
    todayRaces,
    tomorrowRaces,
    counts: {
      live: Math.max(liveNow.length, liveRaceCount),
      today: todayRaces.length,
      tomorrow: tomorrowRaces.length,
    },
    updatedAt: new Date().toISOString(),
  };
}

// ---------------------------------------------------------------------------
// Global Search
// ---------------------------------------------------------------------------

function matchRank(
  text: string | null | undefined,
  queryNormalized: string
): number {
  if (!text || !queryNormalized) return 0;
  const normalized = normalizeSearchText(text);
  if (normalized === queryNormalized) return 4;
  if (normalized.startsWith(queryNormalized)) return 3;
  if (normalized.split(" ").some((w) => w.startsWith(queryNormalized))) {
    return 2;
  }
  if (normalized.includes(queryNormalized)) return 1;
  return 0;
}

export function globalSearch(
  query: string,
  limit: number = 8,
  database: AppDatabase = getDb()
): GlobalSearchResultDto {
  const cleaned = query.trim();
  const maxPerGroup = clampLimit(limit, 8, 50);

  if (!cleaned) {
    return {
      query: "",
      races: [],
      riders: [],
      teams: [],
      broadcasts: [],
      totalCount: 0,
    };
  }

  const qNorm = normalizeSearchText(cleaned) || cleaned.toLowerCase();
  const fetchLimit = Math.min(maxPerGroup * 3, 60);

  // Races
  const raceRows = database
    .select()
    .from(races)
    .where(
      or(
        textSearchMatch(races.name, cleaned),
        slugSearchMatch(races.slug, cleaned),
        slugSearchMatch(races.seriesSlug, cleaned),
        textSearchMatch(races.location, cleaned),
        textSearchMatch(races.countryName, cleaned),
        lowerLike(races.uciClass, cleaned),
        textSearchMatch(races.winnerName, cleaned),
        slugSearchMatch(races.winnerSlug, cleaned)
      )
    )
    .orderBy(desc(races.season), desc(races.startDate))
    .limit(fetchLimit)
    .all();

  const rankedRaces = raceRows
    .sort((a, b) => {
      const scoreDiff =
        Math.max(matchRank(b.name, qNorm), matchRank(b.seriesSlug, qNorm)) -
        Math.max(matchRank(a.name, qNorm), matchRank(a.seriesSlug, qNorm));
      if (scoreDiff !== 0) return scoreDiff;
      return b.startDate.localeCompare(a.startDate);
    })
    .slice(0, maxPerGroup)
    .map(mapRaceRow);

  // Riders
  const riderRows = database
    .select({
      rider: riders,
      teamSlug: teams.slug,
    })
    .from(riders)
    .leftJoin(teams, eq(riders.teamId, teams.id))
    .where(
      or(
        textSearchMatch(riders.fullName, cleaned),
        slugSearchMatch(riders.slug, cleaned),
        textSearchMatch(riders.teamName, cleaned),
        lowerLike(riders.nationality, cleaned)
      )
    )
    .orderBy(
      sql`CASE WHEN ${riders.uciRoadRank} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(riders.uciRoadRank),
      desc(riders.careerWins)
    )
    .limit(fetchLimit)
    .all();

  const rankedRiders = riderRows
    .sort((a, b) => {
      const scoreDiff =
        Math.max(
          matchRank(b.rider.fullName, qNorm),
          matchRank(b.rider.slug, qNorm)
        ) -
        Math.max(
          matchRank(a.rider.fullName, qNorm),
          matchRank(a.rider.slug, qNorm)
        );
      if (scoreDiff !== 0) return scoreDiff;
      return (a.rider.uciRoadRank ?? 99999) - (b.rider.uciRoadRank ?? 99999);
    })
    .slice(0, maxPerGroup)
    .map((r) => mapRiderRow(r.rider, r.teamSlug ?? null));

  // Teams
  const teamRows = database
    .select()
    .from(teams)
    .where(
      or(
        textSearchMatch(teams.name, cleaned),
        slugSearchMatch(teams.slug, cleaned),
        lowerLike(teams.code, cleaned)
      )
    )
    .orderBy(
      sql`CASE WHEN ${teams.uciRank} IS NULL THEN 1 ELSE 0 END ASC`,
      asc(teams.uciRank)
    )
    .limit(fetchLimit)
    .all();

  const rankedTeams = teamRows
    .sort((a, b) => {
      const scoreDiff =
        Math.max(matchRank(b.name, qNorm), matchRank(b.code, qNorm)) -
        Math.max(matchRank(a.name, qNorm), matchRank(a.code, qNorm));
      if (scoreDiff !== 0) return scoreDiff;
      return (a.uciRank ?? 9999) - (b.uciRank ?? 9999);
    })
    .slice(0, maxPerGroup)
    .map((t) => mapTeamRow(t));

  // TV Broadcasts
  const broadcastRows = database
    .select({
      broadcast: tvBroadcasts,
      race: races,
      stage: stages,
    })
    .from(tvBroadcasts)
    .leftJoin(races, eq(tvBroadcasts.raceId, races.id))
    .leftJoin(stages, eq(tvBroadcasts.stageId, stages.id))
    .where(
      or(
        textSearchMatch(tvBroadcasts.broadcaster, cleaned),
        textSearchMatch(tvBroadcasts.raceNameFallback, cleaned),
        textSearchMatch(tvBroadcasts.countryName, cleaned),
        textSearchMatch(races.name, cleaned),
        slugSearchMatch(races.slug, cleaned),
        slugSearchMatch(races.seriesSlug, cleaned)
      )
    )
    .orderBy(desc(tvBroadcasts.date), asc(tvBroadcasts.startTimeUtc))
    .limit(fetchLimit)
    .all();

  const rankedBroadcasts: TvBroadcastWithRaceDto[] = broadcastRows
    .sort((a, b) => {
      const scoreB = Math.max(
        matchRank(b.broadcast.broadcaster, qNorm),
        matchRank(b.race?.name ?? b.broadcast.raceNameFallback, qNorm)
      );
      const scoreA = Math.max(
        matchRank(a.broadcast.broadcaster, qNorm),
        matchRank(a.race?.name ?? a.broadcast.raceNameFallback, qNorm)
      );
      if (scoreB !== scoreA) return scoreB - scoreA;
      return b.broadcast.date.localeCompare(a.broadcast.date);
    })
    .slice(0, maxPerGroup)
    .map((r) => ({
      ...mapTvBroadcastRow(r.broadcast),
      raceSlug: r.race?.slug ?? null,
      raceName:
        r.race?.name ?? r.broadcast.raceNameFallback ?? "Unbekanntes Rennen",
      discipline: r.race ? asDiscipline(r.race.discipline) : null,
      gender: r.race ? asGender(r.race.gender) : null,
      uciClass: r.race?.uciClass ?? null,
      raceCountryCode: r.race?.countryCode ?? null,
      raceStatus: r.race ? asRaceStatus(r.race.status) : null,
      stageName: r.stage?.name ?? null,
      stageNumber: r.stage?.stageNumber ?? null,
    }));

  return {
    query: cleaned,
    races: rankedRaces,
    riders: rankedRiders,
    teams: rankedTeams,
    broadcasts: rankedBroadcasts,
    totalCount:
      rankedRaces.length +
      rankedRiders.length +
      rankedTeams.length +
      rankedBroadcasts.length,
  };
}

// ---------------------------------------------------------------------------
// Sync Status & Health
// ---------------------------------------------------------------------------

export function getSyncStatus(database: AppDatabase = getDb()): SyncStatusDto {
  const recentRows = database
    .select()
    .from(syncRuns)
    .orderBy(desc(syncRuns.startedAt), desc(syncRuns.id))
    .limit(30)
    .all();

  const allRuns = database
    .select()
    .from(syncRuns)
    .orderBy(desc(syncRuns.startedAt), desc(syncRuns.id))
    .limit(500)
    .all();

  const bySource = new Map<string, SyncRunRow[]>();
  for (const run of allRuns) {
    const list = bySource.get(run.sourceKey) ?? [];
    list.push(run);
    bySource.set(run.sourceKey, list);
  }

  const sources: SourceHealthSummary[] = Array.from(bySource.entries())
    .map(([sourceKey, runs]): SourceHealthSummary => {
      const latest = runs[0];
      const lastSuccess = runs.find(
        (r) => r.status === "success" || r.status === "partial"
      );
      const errorCount = runs.filter((r) => r.status === "error").length;

      return {
        sourceKey,
        lastStatus: latest ? asSyncStatus(latest.status) : "never",
        lastRunAt: latest?.startedAt ?? null,
        lastSuccessAt: lastSuccess?.finishedAt ?? lastSuccess?.startedAt ?? null,
        lastDurationMs: latest?.durationMs ?? null,
        lastRecordsProcessed: latest?.recordsProcessed ?? 0,
        lastRecordsUpserted: latest?.recordsUpserted ?? 0,
        totalRuns: runs.length,
        errorCount,
        lastErrorMessage:
          latest?.status === "error" ? (latest.errorMessage ?? null) : null,
      };
    })
    .sort((a, b) => a.sourceKey.localeCompare(b.sourceKey));

  const latestOverall = recentRows[0];
  const isRunning = recentRows.some((r) => r.status === "running");

  return {
    sources,
    recentRuns: recentRows.map(mapSyncRunRow),
    counts: getDatabaseCounts(database),
    lastSyncAt:
      latestOverall?.finishedAt ?? latestOverall?.startedAt ?? null,
    isRunning,
  };
}
