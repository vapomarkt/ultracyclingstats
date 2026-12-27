// Shared domain types, DTOs, filter contracts, and source adapter interfaces for UltraCyclingStats.

export type Discipline = "road" | "cyclocross";
export type Gender = "men" | "women" | "mixed";
export type AgeCategory = "elite" | "u23" | "junior";
export type RaceStatus = "upcoming" | "live" | "finished" | "cancelled";
export type ClassificationType =
  | "result"
  | "stage"
  | "gc"
  | "points"
  | "kom"
  | "youth"
  | "team";
export type TvAccessType = "free" | "pay" | "stream" | "freemium";
export type RankingType = "individual" | "team" | "nation";
export type LiveEventStatus =
  | "live"
  | "upcoming_today"
  | "finished_today"
  | "recent";
export type WatchlistEntityType = "race" | "rider" | "team";
export type SyncRunStatus = "running" | "success" | "partial" | "error";
export type Language = "de" | "en";
export type ThemeMode = "system" | "light" | "dark";
export type ProfileType =
  | "flat"
  | "hilly"
  | "mountain"
  | "itt"
  | "ttt"
  | "cobbles"
  | "gravel"
  | "cx"
  | "circuit"
  | "unknown";

// ---------------------------------------------------------------------------
// Parsed JSON structures stored in text *_json columns
// ---------------------------------------------------------------------------

export interface ProfilePoint {
  km: number;
  elevationM: number;
  label?: string;
}

export type SourceUrlsMap = Record<string, string>;

export interface PalmaresItem {
  year?: number | null;
  raceName: string;
  raceSlug?: string | null;
  result?: string | null;
  count?: number | null;
  uciClass?: string | null;
  discipline?: Discipline | string | null;
}

export interface UpcomingProgramItem {
  raceName: string;
  raceSlug?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  uciClass?: string | null;
  countryCode?: string | null;
  discipline?: Discipline | string | null;
}

export interface TrackerLink {
  label: string;
  url: string;
  type?:
    | "live_timing"
    | "live_blog"
    | "tv"
    | "official"
    | "pcs"
    | "firstcycling"
    | "uci"
    | "other";
}

export interface LiveUpdateItem {
  timeUtc?: string | null;
  timeLabel?: string | null;
  kmRemaining?: number | null;
  text: string;
  type?: "info" | "attack" | "sprint" | "kom" | "crash" | "finish" | "gap";
}

export interface PodiumEntry {
  rank: number;
  riderName: string;
  riderSlug?: string | null;
  riderNationality?: string | null;
  teamName?: string | null;
  teamSlug?: string | null;
  timeText?: string | null;
  gapSeconds?: number | null;
}

// ---------------------------------------------------------------------------
// Core Entity DTOs
// ---------------------------------------------------------------------------

export interface RaceDto {
  id: number;
  slug: string;
  seriesSlug: string;
  name: string;
  season: number;
  discipline: Discipline;
  gender: Gender;
  ageCategory: AgeCategory;
  uciClass: string | null;
  countryCode: string | null;
  countryName: string | null;
  location: string | null;
  startDate: string;
  endDate: string;
  startTimeUtc: string | null;
  isStageRace: boolean;
  stageCount: number;
  distanceKm: number | null;
  elevationM: number | null;
  profileType: string | null;
  status: RaceStatus;
  winnerName: string | null;
  winnerSlug: string | null;
  winnerNationality: string | null;
  winnerTeam: string | null;
  officialWebsite: string | null;
  liveTimingUrl: string | null;
  liveBlogUrl: string | null;
  startlistPdfUrl: string | null;
  sourceUrls: SourceUrlsMap;
  detailsHydratedAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface TvBroadcastDto {
  id: number;
  raceId: number | null;
  raceNameFallback: string | null;
  stageId: number | null;
  countryCode: string;
  countryName: string | null;
  broadcaster: string;
  accessType: TvAccessType;
  startTimeUtc: string | null;
  endTimeUtc: string | null;
  date: string;
  streamUrl: string | null;
  guideUrl: string | null;
  notes: string | null;
  source: string;
  isManual: boolean;
  updatedAt: string;
}

export interface TvBroadcastWithRaceDto extends TvBroadcastDto {
  raceSlug: string | null;
  raceName: string;
  discipline: Discipline | null;
  gender: Gender | null;
  uciClass: string | null;
  raceCountryCode: string | null;
  raceStatus: RaceStatus | null;
  stageName: string | null;
  stageNumber: string | null;
}

export interface TvBroadcastInput {
  raceId?: number | null;
  raceNameFallback?: string | null;
  stageId?: number | null;
  countryCode: string;
  countryName?: string | null;
  broadcaster: string;
  accessType?: TvAccessType;
  startTimeUtc?: string | null;
  endTimeUtc?: string | null;
  date: string;
  streamUrl?: string | null;
  guideUrl?: string | null;
  notes?: string | null;
  source?: string;
}

export type TvBroadcastUpdateInput = Partial<TvBroadcastInput>;

export interface RaceWithBroadcastsDto extends RaceDto {
  broadcasts: TvBroadcastDto[];
  countryBroadcasts: TvBroadcastDto[];
  isToday?: boolean;
  isNext7Days?: boolean;
}

export interface RaceWithPodiumDto extends RaceDto {
  podium: PodiumEntry[];
  broadcasts?: TvBroadcastDto[];
}

export interface StageDto {
  id: number;
  raceId: number;
  stageNumber: string;
  stageOrder: number;
  name: string;
  date: string | null;
  startTimeUtc: string | null;
  endTimeUtc: string | null;
  startLocation: string | null;
  finishLocation: string | null;
  distanceKm: number | null;
  elevationM: number | null;
  profileType: string | null;
  profilePoints: ProfilePoint[];
  status: RaceStatus;
  winnerName: string | null;
  winnerSlug: string | null;
  winnerTeam: string | null;
  sourceUrl: string | null;
}

export interface TeamDto {
  id: number;
  slug: string;
  name: string;
  code: string | null;
  discipline: Discipline;
  gender: Gender;
  category: string | null;
  countryCode: string | null;
  season: number | null;
  uciRank: number | null;
  uciPoints: number | null;
  seasonWins: number;
  jerseyColor: string | null;
  sourceUrls: SourceUrlsMap;
  updatedAt: string;
  rosterCount?: number;
}

export interface RiderDto {
  id: number;
  slug: string;
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  nationality: string | null;
  gender: Gender;
  birthDate: string | null;
  birthPlace: string | null;
  heightCm: number | null;
  weightKg: number | null;
  teamId: number | null;
  teamName: string | null;
  teamSlug?: string | null;
  disciplines: string[];
  specialty: string | null;
  uciRoadRank: number | null;
  uciRoadPoints: number | null;
  uciCxRank: number | null;
  uciCxPoints: number | null;
  careerWins: number;
  palmares: PalmaresItem[];
  upcomingProgram: UpcomingProgramItem[];
  sourceUrls: SourceUrlsMap;
  detailsHydratedAt: string | null;
  updatedAt: string;
}

export interface RaceResultDto {
  id: number;
  raceId: number;
  stageId: number | null;
  classification: ClassificationType;
  rank: number | null;
  rankLabel: string | null;
  riderId: number | null;
  riderName: string;
  riderSlug: string | null;
  riderNationality: string | null;
  teamName: string | null;
  teamSlug: string | null;
  timeText: string | null;
  gapSeconds: number | null;
  points: number | null;
  uciPoints: number | null;
  age: number | null;
  source: string | null;
}

export interface RiderResultWithRaceDto extends RaceResultDto {
  raceSlug: string;
  raceName: string;
  raceDate: string;
  raceSeason: number;
  raceDiscipline: Discipline;
  raceUciClass: string | null;
  raceCountryCode: string | null;
  stageName: string | null;
  stageNumber: string | null;
}

export interface StartlistEntryDto {
  id: number;
  raceId: number;
  riderId: number | null;
  riderName: string;
  riderSlug: string | null;
  riderNationality: string | null;
  teamName: string | null;
  teamSlug: string | null;
  bibNumber: string | null;
  isFavorite: boolean;
  favoriteStars: number;
  status: string | null;
  source: string | null;
}

export interface RaceHistoryDto {
  id: number;
  seriesSlug: string;
  year: number;
  raceName: string;
  winnerName: string;
  winnerSlug: string | null;
  winnerNationality: string | null;
  winnerTeam: string | null;
  secondName: string | null;
  thirdName: string | null;
  source: string | null;
}

export interface UciRankingDto {
  id: number;
  discipline: Discipline;
  gender: Gender;
  rankingType: RankingType;
  rank: number;
  prevRank: number | null;
  rankDelta: number | null;
  entityName: string;
  entitySlug: string | null;
  nationality: string | null;
  teamName: string | null;
  points: number;
  snapshotDate: string;
  source: string | null;
}

export interface LiveEventDto {
  id: number;
  raceId: number | null;
  raceSlug: string | null;
  slug: string;
  raceName: string;
  stageName: string | null;
  discipline: Discipline;
  gender: Gender;
  uciClass: string | null;
  date: string;
  startTimeUtc: string | null;
  status: LiveEventStatus;
  routeSummary: string | null;
  distanceKm: number | null;
  kmRemaining: number | null;
  progressPct: number | null;
  trackerLinks: TrackerLink[];
  liveUpdates: LiveUpdateItem[];
  podium: PodiumEntry[];
  broadcasts?: TvBroadcastDto[];
  source: string | null;
  updatedAt: string;
}

export interface WatchlistItemDto {
  id: number;
  entityType: WatchlistEntityType;
  entitySlug: string;
  entityName: string;
  meta: Record<string, unknown>;
  createdAt: string;
}

export interface EnrichedWatchlistItemDto extends WatchlistItemDto {
  race?: RaceWithBroadcastsDto | null;
  rider?: RiderDto | null;
  team?: TeamDto | null;
  upcomingRaces: RaceDto[];
  recentResults: RiderResultWithRaceDto[];
}

export interface AppPreferences {
  language: Language;
  theme: ThemeMode;
  defaultTvCountry: string;
  timezone: string;
  syncIntervalHours: number;
}

export interface SyncRunDto {
  id: number;
  sourceKey: string;
  scope: string;
  status: SyncRunStatus;
  startedAt: string;
  finishedAt: string | null;
  durationMs: number | null;
  recordsProcessed: number;
  recordsUpserted: number;
  errorMessage: string | null;
  details: Record<string, unknown>;
}

export interface SourceHealthSummary {
  sourceKey: string;
  lastStatus: SyncRunStatus | "never";
  lastRunAt: string | null;
  lastSuccessAt: string | null;
  lastDurationMs: number | null;
  lastRecordsProcessed: number;
  lastRecordsUpserted: number;
  totalRuns: number;
  errorCount: number;
  lastErrorMessage: string | null;
}

export interface DatabaseCounts {
  races: number;
  stages: number;
  riders: number;
  teams: number;
  raceResults: number;
  startlistEntries: number;
  raceHistory: number;
  tvBroadcasts: number;
  uciRankings: number;
  liveEvents: number;
  watchlistItems: number;
}

export interface SyncStatusDto {
  sources: SourceHealthSummary[];
  recentRuns: SyncRunDto[];
  counts: DatabaseCounts;
  lastSyncAt: string | null;
  isRunning: boolean;
}

// ---------------------------------------------------------------------------
// Composite Page / API Response DTOs
// ---------------------------------------------------------------------------

export interface DashboardDataDto {
  today: string;
  countryCode: string;
  timezone: string;
  upcomingRaces: RaceWithBroadcastsDto[];
  latestResults: RaceWithPodiumDto[];
  watchlist: EnrichedWatchlistItemDto[];
  topRankings: {
    roadMen: UciRankingDto[];
    roadWomen: UciRankingDto[];
    cxMen: UciRankingDto[];
    cxWomen: UciRankingDto[];
  };
  tvHighlights: TvBroadcastWithRaceDto[];
  liveCount: number;
  livePreview: LiveEventDto[];
  lastSync: {
    lastSyncAt: string | null;
    isRunning: boolean;
    lastStatus: SyncRunStatus | "never";
    counts: DatabaseCounts;
  };
}

export interface PaginatedResponse<T> {
  items: T[];
  total: number;
  limit: number;
  offset: number;
}

export type CalendarResponseDto = PaginatedResponse<RaceWithBroadcastsDto>;
export type ResultsResponseDto = PaginatedResponse<RaceWithPodiumDto>;
export type RidersResponseDto = PaginatedResponse<RiderDto>;
export type TeamsResponseDto = PaginatedResponse<TeamDto>;

export interface RaceDetailDto {
  race: RaceDto;
  stages: StageDto[];
  results: RaceResultDto[];
  resultsByClassification: Record<ClassificationType, RaceResultDto[]>;
  stageResultsByStageId: Record<number, RaceResultDto[]>;
  availableClassifications: ClassificationType[];
  startlist: StartlistEntryDto[];
  favorites: StartlistEntryDto[];
  history: RaceHistoryDto[];
  tvBroadcasts: TvBroadcastDto[];
  liveEvent: LiveEventDto | null;
  isWatchlisted: boolean;
}

export interface TvScheduleResponseDto {
  items: TvBroadcastWithRaceDto[];
  total: number;
  availableCountries: Array<{ code: string; name: string; count: number }>;
  availableBroadcasters: Array<{ name: string; count: number }>;
}

export interface RiderDetailDto {
  rider: RiderDto;
  team: TeamDto | null;
  results: RiderResultWithRaceDto[];
  upcomingRaces: RaceDto[];
  isWatchlisted: boolean;
}

export interface TeamDetailDto {
  team: TeamDto;
  roster: RiderDto[];
  recentWins: RiderResultWithRaceDto[];
  upcomingRaces: RaceDto[];
  isWatchlisted: boolean;
}

export interface UciRankingsResponseDto {
  items: UciRankingDto[];
  total: number;
  snapshotDate: string | null;
  discipline: Discipline;
  gender: Gender;
  rankingType: RankingType;
}

export interface LiveHubDataDto {
  today: string;
  tomorrow: string;
  liveNow: LiveEventDto[];
  startingToday: LiveEventDto[];
  finishedToday: LiveEventDto[];
  recentEvents: LiveEventDto[];
  todayRaces: RaceWithBroadcastsDto[];
  tomorrowRaces: RaceWithBroadcastsDto[];
  counts: {
    live: number;
    today: number;
    tomorrow: number;
  };
  updatedAt: string;
}

export interface GlobalSearchResultDto {
  query: string;
  races: RaceDto[];
  riders: RiderDto[];
  teams: TeamDto[];
  broadcasts: TvBroadcastWithRaceDto[];
  totalCount: number;
}

// ---------------------------------------------------------------------------
// Query Filter Types
// ---------------------------------------------------------------------------

export interface DashboardFilters {
  countryCode?: string;
  discipline?: string;
  gender?: string;
}

export interface CalendarFilters {
  season?: number;
  month?: number;
  discipline?: string;
  gender?: string;
  ageCategory?: string;
  uciClass?: string;
  countryCode?: string;
  tvOnly?: boolean;
  tvCountry?: string;
  search?: string;
  status?: string;
  fromDate?: string;
  toDate?: string;
  limit?: number;
  offset?: number;
}

export interface ResultsFilters {
  season?: number;
  month?: number;
  discipline?: string;
  gender?: string;
  ageCategory?: string;
  uciClass?: string;
  countryCode?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

export interface TvScheduleFilters {
  countryCode?: string;
  accessType?: string;
  discipline?: string;
  gender?: string;
  fromDate?: string;
  toDate?: string;
  search?: string;
  includePast?: boolean;
  raceId?: number;
  limit?: number;
  offset?: number;
}

export interface RiderFilters {
  search?: string;
  discipline?: string;
  gender?: string;
  nationality?: string;
  teamSlug?: string;
  limit?: number;
  offset?: number;
}

export interface TeamFilters {
  search?: string;
  discipline?: string;
  gender?: string;
  category?: string;
  countryCode?: string;
  season?: number;
  limit?: number;
  offset?: number;
}

export interface UciRankingFilters {
  discipline?: string;
  gender?: string;
  rankingType?: string;
  search?: string;
  limit?: number;
  offset?: number;
}

// ---------------------------------------------------------------------------
// Source Adapter & Sync Engine Contracts
// ---------------------------------------------------------------------------

export type SyncScope =
  | "full"
  | "calendar"
  | "results"
  | "rankings"
  | "tv"
  | "live"
  | "riders"
  | "teams"
  | "race_detail"
  | "rider_detail";

export interface SourceSyncResult {
  sourceKey: string;
  scope: string;
  status: Exclude<SyncRunStatus, "running">;
  recordsProcessed: number;
  recordsUpserted: number;
  errorMessage?: string | null;
  details?: Record<string, unknown>;
}

export interface SourceAdapter {
  key: string;
  name: string;
  description: string;
  supportedScopes: SyncScope[];
  sync: (
    scope: SyncScope,
    options?: Record<string, unknown>
  ) => Promise<SourceSyncResult>;
}

// ---------------------------------------------------------------------------
// Formatting / UI Badge Metadata Types
// ---------------------------------------------------------------------------

export interface CountryInfo {
  code: string;
  nameDe: string;
  nameEn: string;
  flag: string;
  iocCode?: string;
}

export type UciClassTier =
  | "worldtour"
  | "womens-worldtour"
  | "pro"
  | "class1"
  | "class2"
  | "championship"
  | "cx-wc"
  | "cx-c1"
  | "cx-c2"
  | "youth"
  | "other";

export interface UciClassMeta {
  code: string;
  label: string;
  labelDe: string;
  labelEn: string;
  tier: UciClassTier;
  colorClass: string;
  badgeVariant: "gold" | "purple" | "blue" | "emerald" | "slate" | "amber" | "rose";
}
