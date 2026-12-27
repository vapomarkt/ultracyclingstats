import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDbForTesting,
  DEFAULT_PREFERENCES_MAP,
  resetDbForTesting,
  setDbForTesting,
  type AppDatabase,
} from "@/db";
import {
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
} from "@/db/schema";
import {
  addWatchlistItem,
  createManualTvBroadcast,
  deleteTvBroadcast,
  getCalendarRaces,
  getDashboardData,
  getEnrichedWatchlist,
  getLiveHubData,
  getPreferences,
  getRaceDetailBySlug,
  getResultsRaces,
  getRiderDetailBySlug,
  getRiders,
  getSyncStatus,
  getTeamDetailBySlug,
  getTeams,
  getTvSchedule,
  getUciRankings,
  getWatchlist,
  globalSearch,
  isInWatchlist,
  removeWatchlistItem,
  updatePreferences,
  updateTvBroadcast,
} from "@/db/queries";
import { addDaysIso, getTodayIso } from "@/lib/format";

const EXPECTED_TABLES = [
  "app_preferences",
  "live_events",
  "race_history",
  "race_results",
  "races",
  "riders",
  "stages",
  "startlist_entries",
  "sync_runs",
  "teams",
  "tv_broadcasts",
  "uci_rankings",
  "watchlist_items",
];

function seedRichDataset(database: AppDatabase) {
  const today = getTodayIso("Europe/Berlin");
  const yesterday = addDaysIso(today, -1);
  const twoDaysAgo = addDaysIso(today, -2);
  const tomorrow = addDaysIso(today, 1);
  const in3Days = addDaysIso(today, 3);
  const in20Days = addDaysIso(today, 20);
  const currentSeason = Number(today.slice(0, 4));

  // Teams
  const uaeTeam = database
    .insert(teams)
    .values({
      slug: "uae-team-emirates",
      name: "UAE Team Emirates XRG",
      code: "UAD",
      discipline: "road",
      gender: "men",
      category: "WT",
      countryCode: "AE",
      season: currentSeason,
      uciRank: 1,
      uciPoints: 31500,
      seasonWins: 42,
      jerseyColor: "#111827",
    })
    .returning()
    .get();

  const alpecinTeam = database
    .insert(teams)
    .values({
      slug: "alpecin-deceuninck",
      name: "Alpecin-Deceuninck",
      code: "ADC",
      discipline: "cyclocross",
      gender: "men",
      category: "WT",
      countryCode: "BE",
      season: currentSeason,
      uciRank: 3,
      uciPoints: 18900,
      seasonWins: 19,
    })
    .returning()
    .get();

  const sdWorxTeam = database
    .insert(teams)
    .values({
      slug: "team-sd-worx-protime",
      name: "Team SD Worx - Protime",
      code: "SDW",
      discipline: "road",
      gender: "women",
      category: "WWT",
      countryCode: "NL",
      season: currentSeason,
      uciRank: 1,
      uciPoints: 22400,
      seasonWins: 35,
    })
    .returning()
    .get();

  // Riders
  const pogacar = database
    .insert(riders)
    .values({
      slug: "tadej-pogacar",
      fullName: "Tadej Pogačar",
      firstName: "Tadej",
      lastName: "Pogačar",
      nationality: "SI",
      gender: "men",
      birthDate: "1998-09-21",
      birthPlace: "Komenda",
      heightCm: 176,
      weightKg: 66,
      teamId: uaeTeam.id,
      teamName: uaeTeam.name,
      disciplines: "road",
      specialty: "GC / Climber",
      uciRoadRank: 1,
      uciRoadPoints: 11200,
      careerWins: 88,
      palmaresJson: JSON.stringify([
        { year: 2024, raceName: "Tour de France", result: "1st", uciClass: "2.UWT" },
      ]),
      upcomingProgramJson: JSON.stringify([
        { raceName: "Tour de France", startDate: today, uciClass: "2.UWT" },
      ]),
    })
    .returning()
    .get();

  const mvdp = database
    .insert(riders)
    .values({
      slug: "mathieu-van-der-poel",
      fullName: "Mathieu van der Poel",
      firstName: "Mathieu",
      lastName: "van der Poel",
      nationality: "NL",
      gender: "men",
      birthDate: "1995-01-19",
      teamId: alpecinTeam.id,
      teamName: alpecinTeam.name,
      disciplines: "road,cyclocross",
      specialty: "Classics / CX",
      uciRoadRank: 4,
      uciRoadPoints: 5400,
      uciCxRank: 1,
      uciCxPoints: 2650,
      careerWins: 55,
    })
    .returning()
    .get();

  const vollering = database
    .insert(riders)
    .values({
      slug: "demi-vollering",
      fullName: "Demi Vollering",
      firstName: "Demi",
      lastName: "Vollering",
      nationality: "NL",
      gender: "women",
      birthDate: "1996-11-15",
      teamId: sdWorxTeam.id,
      teamName: sdWorxTeam.name,
      disciplines: "road",
      specialty: "GC / Classics",
      uciRoadRank: 1,
      uciRoadPoints: 6200,
      careerWins: 46,
    })
    .returning()
    .get();

  // Races
  const tdfRace = database
    .insert(races)
    .values({
      slug: `tour-de-france-${currentSeason}`,
      seriesSlug: "tour-de-france",
      name: "Tour de France",
      season: currentSeason,
      discipline: "road",
      gender: "men",
      ageCategory: "elite",
      uciClass: "2.UWT",
      countryCode: "FR",
      countryName: "Frankreich",
      location: "Lille – Paris",
      startDate: today,
      endDate: addDaysIso(today, 2),
      startTimeUtc: `${today}T11:30:00Z`,
      isStageRace: true,
      stageCount: 2,
      distanceKm: 345.5,
      elevationM: 5200,
      profileType: "mountain",
      status: "live",
      officialWebsite: "https://www.letour.fr",
    })
    .returning()
    .get();

  const cxRace = database
    .insert(races)
    .values({
      slug: `uci-cx-world-cup-zonhoven-${currentSeason}`,
      seriesSlug: "uci-cx-world-cup-zonhoven",
      name: "UCI Cyclo-cross World Cup Zonhoven",
      season: currentSeason,
      discipline: "cyclocross",
      gender: "men",
      ageCategory: "elite",
      uciClass: "CDM",
      countryCode: "BE",
      countryName: "Belgien",
      location: "Zonhoven",
      startDate: tomorrow,
      endDate: tomorrow,
      startTimeUtc: `${tomorrow}T14:10:00Z`,
      isStageRace: false,
      stageCount: 1,
      distanceKm: 24.5,
      profileType: "cx",
      status: "upcoming",
    })
    .returning()
    .get();

  const womenRace = database
    .insert(races)
    .values({
      slug: `strade-bianche-donne-${currentSeason}`,
      seriesSlug: "strade-bianche-donne",
      name: "Strade Bianche Donne",
      season: currentSeason,
      discipline: "road",
      gender: "women",
      ageCategory: "elite",
      uciClass: "1.WWT",
      countryCode: "IT",
      countryName: "Italien",
      location: "Siena",
      startDate: in3Days,
      endDate: in3Days,
      isStageRace: false,
      stageCount: 1,
      distanceKm: 137,
      profileType: "gravel",
      status: "upcoming",
    })
    .returning()
    .get();

  const u23Race = database
    .insert(races)
    .values({
      slug: `tour-de-l-avenir-${currentSeason}`,
      seriesSlug: "tour-de-l-avenir",
      name: "Tour de l'Avenir",
      season: currentSeason,
      discipline: "road",
      gender: "men",
      ageCategory: "u23",
      uciClass: "2.Ncup",
      countryCode: "FR",
      countryName: "Frankreich",
      location: "Alpen",
      startDate: in20Days,
      endDate: addDaysIso(in20Days, 4),
      isStageRace: true,
      stageCount: 5,
      status: "upcoming",
    })
    .returning()
    .get();

  const finishedOneDay = database
    .insert(races)
    .values({
      slug: `milano-sanremo-${currentSeason}`,
      seriesSlug: "milano-sanremo",
      name: "Milano-Sanremo",
      season: currentSeason,
      discipline: "road",
      gender: "men",
      ageCategory: "elite",
      uciClass: "1.UWT",
      countryCode: "IT",
      countryName: "Italien",
      location: "Pavia – Sanremo",
      startDate: yesterday,
      endDate: yesterday,
      isStageRace: false,
      stageCount: 1,
      distanceKm: 288,
      status: "finished",
      winnerName: "Mathieu van der Poel",
      winnerSlug: "mathieu-van-der-poel",
      winnerNationality: "NL",
      winnerTeam: alpecinTeam.name,
    })
    .returning()
    .get();

  const finishedFallbackWinner = database
    .insert(races)
    .values({
      slug: `omloop-het-nieuwsblad-${currentSeason}`,
      seriesSlug: "omloop-het-nieuwsblad",
      name: "Omloop Het Nieuwsblad",
      season: currentSeason,
      discipline: "road",
      gender: "women",
      ageCategory: "elite",
      uciClass: "1.WWT",
      countryCode: "BE",
      countryName: "Belgien",
      location: "Gent – Ninove",
      startDate: twoDaysAgo,
      endDate: twoDaysAgo,
      isStageRace: false,
      stageCount: 1,
      status: "finished",
      winnerName: "Demi Vollering",
      winnerSlug: "demi-vollering",
      winnerNationality: "NL",
      winnerTeam: sdWorxTeam.name,
    })
    .returning()
    .get();

  const cancelledRace = database
    .insert(races)
    .values({
      slug: `cancelled-classic-${currentSeason}`,
      seriesSlug: "cancelled-classic",
      name: "Cancelled Winter Classic",
      season: currentSeason,
      discipline: "road",
      gender: "men",
      ageCategory: "elite",
      uciClass: "1.1",
      countryCode: "DE",
      countryName: "Deutschland",
      startDate: yesterday,
      endDate: yesterday,
      status: "cancelled",
    })
    .returning()
    .get();

  // Stages for Tour de France
  const stage1 = database
    .insert(stages)
    .values({
      raceId: tdfRace.id,
      stageNumber: "1",
      stageOrder: 1,
      name: "Stage 1: Lille – Boulogne",
      date: today,
      startTimeUtc: `${today}T11:30:00Z`,
      startLocation: "Lille",
      finishLocation: "Boulogne-sur-Mer",
      distanceKm: 185,
      elevationM: 2100,
      profileType: "hilly",
      profilePointsJson: JSON.stringify([
        { km: 0, elevationM: 30 },
        { km: 100, elevationM: 220, label: "Côte de Cassel" },
        { km: 185, elevationM: 55 },
      ]),
      status: "live",
    })
    .returning()
    .get();

  const stage2 = database
    .insert(stages)
    .values({
      raceId: tdfRace.id,
      stageNumber: "2",
      stageOrder: 2,
      name: "Stage 2: Alps Summit",
      date: tomorrow,
      startLocation: "Grenoble",
      finishLocation: "Alpe d'Huez",
      distanceKm: 160.5,
      elevationM: 3100,
      profileType: "mountain",
      status: "upcoming",
    })
    .returning()
    .get();

  // Results for Milano-Sanremo & Tour de France
  database
    .insert(raceResults)
    .values([
      {
        raceId: finishedOneDay.id,
        classification: "result",
        rank: 1,
        riderId: mvdp.id,
        riderName: mvdp.fullName,
        riderSlug: mvdp.slug,
        riderNationality: "NL",
        teamName: alpecinTeam.name,
        teamSlug: alpecinTeam.slug,
        timeText: "6:14:22",
        gapSeconds: 0,
        uciPoints: 800,
      },
      {
        raceId: finishedOneDay.id,
        classification: "result",
        rank: 2,
        riderId: pogacar.id,
        riderName: pogacar.fullName,
        riderSlug: pogacar.slug,
        riderNationality: "SI",
        teamName: uaeTeam.name,
        teamSlug: uaeTeam.slug,
        timeText: "+0:02",
        gapSeconds: 2,
        uciPoints: 640,
      },
      {
        raceId: tdfRace.id,
        stageId: stage1.id,
        classification: "stage",
        rank: 1,
        riderId: pogacar.id,
        riderName: pogacar.fullName,
        riderSlug: pogacar.slug,
        riderNationality: "SI",
        teamName: uaeTeam.name,
        teamSlug: uaeTeam.slug,
        timeText: "4:10:00",
        gapSeconds: 0,
      },
      {
        raceId: tdfRace.id,
        classification: "gc",
        rank: 1,
        riderId: pogacar.id,
        riderName: pogacar.fullName,
        riderSlug: pogacar.slug,
        riderNationality: "SI",
        teamName: uaeTeam.name,
        teamSlug: uaeTeam.slug,
        timeText: "4:10:00",
        gapSeconds: 0,
      },
    ])
    .run();

  // Startlist entries
  database
    .insert(startlistEntries)
    .values([
      {
        raceId: tdfRace.id,
        riderId: pogacar.id,
        riderName: pogacar.fullName,
        riderSlug: pogacar.slug,
        riderNationality: "SI",
        teamName: uaeTeam.name,
        teamSlug: uaeTeam.slug,
        bibNumber: "1",
        isFavorite: 1,
        favoriteStars: 5,
        status: "confirmed",
      },
      {
        raceId: tdfRace.id,
        riderId: mvdp.id,
        riderName: mvdp.fullName,
        riderSlug: mvdp.slug,
        riderNationality: "NL",
        teamName: alpecinTeam.name,
        teamSlug: alpecinTeam.slug,
        bibNumber: "11",
        isFavorite: 1,
        favoriteStars: 4,
        status: "confirmed",
      },
      {
        raceId: cxRace.id,
        riderId: mvdp.id,
        riderName: mvdp.fullName,
        riderSlug: mvdp.slug,
        riderNationality: "NL",
        teamName: alpecinTeam.name,
        teamSlug: alpecinTeam.slug,
        bibNumber: "1",
        isFavorite: 1,
        favoriteStars: 5,
      },
    ])
    .run();

  // Race history
  database
    .insert(raceHistory)
    .values([
      {
        seriesSlug: "tour-de-france",
        year: 2024,
        raceName: "Tour de France",
        winnerName: "Tadej Pogačar",
        winnerSlug: "tadej-pogacar",
        winnerNationality: "SI",
        winnerTeam: "UAE Team Emirates",
        secondName: "Jonas Vingegaard",
        thirdName: "Remco Evenepoel",
      },
      {
        seriesSlug: "tour-de-france",
        year: 2023,
        raceName: "Tour de France",
        winnerName: "Jonas Vingegaard",
        winnerSlug: "jonas-vingegaard",
        winnerNationality: "DK",
        winnerTeam: "Jumbo-Visma",
      },
    ])
    .run();

  // TV broadcasts (auto-synced DE, BE, and INT)
  const autoBroadcastDe = database
    .insert(tvBroadcasts)
    .values({
      raceId: tdfRace.id,
      stageId: stage1.id,
      countryCode: "DE",
      countryName: "Deutschland",
      broadcaster: "ARD / Eurosport 1",
      accessType: "free",
      startTimeUtc: `${today}T12:00:00Z`,
      endTimeUtc: `${today}T16:30:00Z`,
      date: today,
      streamUrl: "https://www.sportschau.de/radsport",
      source: "radsport-news",
      isManual: 0,
    })
    .returning()
    .get();

  const autoBroadcastInt = database
    .insert(tvBroadcasts)
    .values({
      raceId: cxRace.id,
      countryCode: "INT",
      countryName: "International",
      broadcaster: "UCI YouTube Live",
      accessType: "stream",
      startTimeUtc: `${tomorrow}T14:00:00Z`,
      date: tomorrow,
      streamUrl: "https://www.youtube.com/uci",
      source: "cyclocross24",
      isManual: 0,
    })
    .returning()
    .get();

  database
    .insert(tvBroadcasts)
    .values({
      raceId: womenRace.id,
      countryCode: "BE",
      countryName: "Belgien",
      broadcaster: "Sporza VRT1",
      accessType: "free",
      startTimeUtc: `${in3Days}T11:30:00Z`,
      date: in3Days,
      source: "domestique",
      isManual: 0,
    })
    .run();

  // UCI Rankings (older + newer snapshot so latest snapshot wins)
  database
    .insert(uciRankings)
    .values([
      {
        discipline: "road",
        gender: "men",
        rankingType: "individual",
        rank: 1,
        prevRank: 1,
        entityName: "Tadej Pogačar",
        entitySlug: "tadej-pogacar",
        nationality: "SI",
        teamName: uaeTeam.name,
        points: 10900,
        snapshotDate: "2026-01-01",
      },
      {
        discipline: "road",
        gender: "men",
        rankingType: "individual",
        rank: 1,
        prevRank: 2,
        entityName: "Tadej Pogačar",
        entitySlug: "tadej-pogacar",
        nationality: "SI",
        teamName: uaeTeam.name,
        points: 11200,
        snapshotDate: "2026-02-01",
      },
      {
        discipline: "road",
        gender: "men",
        rankingType: "individual",
        rank: 2,
        prevRank: 1,
        entityName: "Mathieu van der Poel",
        entitySlug: "mathieu-van-der-poel",
        nationality: "NL",
        teamName: alpecinTeam.name,
        points: 5400,
        snapshotDate: "2026-02-01",
      },
      {
        discipline: "road",
        gender: "women",
        rankingType: "individual",
        rank: 1,
        prevRank: 1,
        entityName: "Demi Vollering",
        entitySlug: "demi-vollering",
        nationality: "NL",
        teamName: sdWorxTeam.name,
        points: 6200,
        snapshotDate: "2026-02-01",
      },
      {
        discipline: "cyclocross",
        gender: "men",
        rankingType: "individual",
        rank: 1,
        prevRank: 3,
        entityName: "Mathieu van der Poel",
        entitySlug: "mathieu-van-der-poel",
        nationality: "NL",
        teamName: alpecinTeam.name,
        points: 2650,
        snapshotDate: "2026-02-01",
      },
    ])
    .run();

  // Live Events
  database
    .insert(liveEvents)
    .values([
      {
        raceId: tdfRace.id,
        slug: tdfRace.slug,
        raceName: tdfRace.name,
        stageName: stage1.name,
        discipline: "road",
        gender: "men",
        uciClass: "2.UWT",
        date: today,
        startTimeUtc: `${today}T11:30:00Z`,
        status: "live",
        routeSummary: "Lille → Boulogne-sur-Mer",
        distanceKm: 185,
        kmRemaining: 42.5,
        progressPct: 77,
        trackerLinksJson: JSON.stringify([
          { label: "Race Center", url: "https://racecenter.letour.fr", type: "live_timing" },
        ]),
        liveUpdatesJson: JSON.stringify([
          { kmRemaining: 45, text: "Breakaway leads by 1:25", type: "gap" },
        ]),
        source: "domestique",
      },
      {
        raceId: cxRace.id,
        slug: cxRace.slug,
        raceName: cxRace.name,
        discipline: "cyclocross",
        gender: "men",
        uciClass: "CDM",
        date: today,
        startTimeUtc: `${today}T15:10:00Z`,
        status: "upcoming_today",
        source: "cyclocross24",
      },
      {
        raceId: finishedOneDay.id,
        slug: finishedOneDay.slug,
        raceName: finishedOneDay.name,
        discipline: "road",
        gender: "men",
        uciClass: "1.UWT",
        date: yesterday,
        status: "finished_today",
        podiumJson: JSON.stringify([
          { rank: 1, riderName: "Mathieu van der Poel", riderSlug: "mathieu-van-der-poel" },
        ]),
        source: "domestique",
      },
    ])
    .run();

  // Sync runs
  database
    .insert(syncRuns)
    .values([
      {
        sourceKey: "uci",
        scope: "full",
        status: "success",
        startedAt: "2026-02-01T06:00:00.000Z",
        finishedAt: "2026-02-01T06:00:12.000Z",
        durationMs: 12000,
        recordsProcessed: 150,
        recordsUpserted: 120,
      },
      {
        sourceKey: "domestique",
        scope: "tv",
        status: "error",
        startedAt: "2026-02-01T07:00:00.000Z",
        finishedAt: "2026-02-01T07:00:03.000Z",
        durationMs: 3000,
        recordsProcessed: 0,
        recordsUpserted: 0,
        errorMessage: "HTTP 503 upstream timeout",
      },
      {
        sourceKey: "domestique",
        scope: "calendar",
        status: "success",
        startedAt: "2026-02-01T05:00:00.000Z",
        finishedAt: "2026-02-01T05:00:05.000Z",
        durationMs: 5000,
        recordsProcessed: 80,
        recordsUpserted: 80,
      },
    ])
    .run();

  return {
    today,
    yesterday,
    tomorrow,
    in3Days,
    currentSeason,
    uaeTeam,
    alpecinTeam,
    sdWorxTeam,
    pogacar,
    mvdp,
    vollering,
    tdfRace,
    cxRace,
    womenRace,
    u23Race,
    finishedOneDay,
    finishedFallbackWinner,
    cancelledRace,
    stage1,
    stage2,
    autoBroadcastDe,
    autoBroadcastInt,
  };
}

describe("Database bootstrap, WAL mode & schema integrity", () => {
  it("enables WAL mode, foreign keys, creates all 13 tables, and seeds default preferences on a file-backed DB", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "ucs-db-test-"));
    const dbFile = path.join(tmpDir, "test.db");
    const { db, sqlite, close } = createDbForTesting(dbFile);

    try {
      const journalMode = sqlite.pragma("journal_mode", { simple: true });
      const foreignKeys = sqlite.pragma("foreign_keys", { simple: true });
      expect(String(journalMode).toLowerCase()).toBe("wal");
      expect(foreignKeys).toBe(1);

      const tableRows = sqlite
        .prepare(
          `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`
        )
        .all() as Array<{ name: string }>;
      expect(tableRows.map((r) => r.name)).toEqual(EXPECTED_TABLES);

      const prefs = getPreferences(db);
      expect(prefs).toEqual({
        language: DEFAULT_PREFERENCES_MAP.language,
        theme: DEFAULT_PREFERENCES_MAP.theme,
        defaultTvCountry: DEFAULT_PREFERENCES_MAP.defaultTvCountry,
        timezone: DEFAULT_PREFERENCES_MAP.timezone,
        syncIntervalHours: Number(DEFAULT_PREFERENCES_MAP.syncIntervalHours),
      });
    } finally {
      close();
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});

describe("Database query layer", () => {
  let db: AppDatabase;
  let close: () => void;

  beforeEach(() => {
    const conn = createDbForTesting(":memory:");
    db = conn.db;
    close = conn.close;
    setDbForTesting(conn.db, conn.sqlite);
  });

  afterEach(() => {
    resetDbForTesting();
    close();
  });

  it("retrieves rich dashboard data (upcoming, results, watchlist, top rankings, TV highlights, live & sync summary)", () => {
    const seed = seedRichDataset(db);
    addWatchlistItem(
      {
        entityType: "race",
        entitySlug: seed.tdfRace.slug,
        entityName: seed.tdfRace.name,
      },
      db
    );

    const dashboard = getDashboardData({ countryCode: "DE" }, db);

    expect(dashboard.countryCode).toBe("DE");
    expect(dashboard.today).toBe(seed.today);
    // Live race should be ranked first in upcomingRaces
    expect(dashboard.upcomingRaces.length).toBeGreaterThanOrEqual(3);
    expect(dashboard.upcomingRaces[0].slug).toBe(seed.tdfRace.slug);
    expect(dashboard.upcomingRaces[0].isToday).toBe(true);
    expect(dashboard.upcomingRaces[0].countryBroadcasts).toHaveLength(1);
    expect(dashboard.upcomingRaces[0].countryBroadcasts[0].broadcaster).toBe(
      "ARD / Eurosport 1"
    );

    // Latest results exclude cancelled races and attach podiums
    expect(dashboard.latestResults.map((r) => r.slug)).not.toContain(
      seed.cancelledRace.slug
    );
    const msr = dashboard.latestResults.find(
      (r) => r.slug === seed.finishedOneDay.slug
    );
    expect(msr?.podium).toHaveLength(2);
    expect(msr?.podium[0].riderName).toBe("Mathieu van der Poel");

    // Top rankings
    expect(dashboard.topRankings.roadMen).toHaveLength(2);
    expect(dashboard.topRankings.roadMen[0].entityName).toBe("Tadej Pogačar");
    expect(dashboard.topRankings.roadWomen[0].entityName).toBe("Demi Vollering");
    expect(dashboard.topRankings.cxMen[0].entityName).toBe("Mathieu van der Poel");

    // TV highlights for DE
    expect(dashboard.tvHighlights.some((b) => b.countryCode === "DE")).toBe(true);
    expect(dashboard.tvHighlights.every((b) => b.countryCode === "DE")).toBe(true);

    // Watchlist & live & sync counts
    expect(dashboard.watchlist).toHaveLength(1);
    expect(dashboard.liveCount).toBe(1);
    expect(dashboard.livePreview).toHaveLength(2);
    expect(dashboard.lastSync.counts.races).toBe(7);
    expect(dashboard.lastSync.counts.riders).toBe(3);
    expect(dashboard.lastSync.lastStatus).toBe("error");
  });

  it("supports multi-filter combinations on getCalendarRaces", () => {
    const seed = seedRichDataset(db);

    // Discipline + gender + uciClass
    const roadMenWt = getCalendarRaces(
      {
        discipline: "road",
        gender: "men",
        uciClass: "2.UWT",
        season: seed.currentSeason,
      },
      db
    );
    expect(roadMenWt.total).toBe(1);
    expect(roadMenWt.items[0].slug).toBe(seed.tdfRace.slug);

    // Age category filter
    const u23 = getCalendarRaces({ ageCategory: "u23" }, db);
    expect(u23.total).toBe(1);
    expect(u23.items[0].slug).toBe(seed.u23Race.slug);

    // Country filter with IOC 3-letter normalization (BEL -> BE)
    const belgium = getCalendarRaces({ countryCode: "BEL" }, db);
    expect(belgium.items.map((r) => r.slug).sort()).toEqual(
      [seed.cxRace.slug, seed.finishedFallbackWinner.slug].sort()
    );

    // tvOnly + tvCountry includes country-specific + INT broadcasts
    const tvDe = getCalendarRaces({ tvOnly: true, tvCountry: "DE" }, db);
    expect(tvDe.items.map((r) => r.slug).sort()).toEqual(
      [seed.tdfRace.slug, seed.cxRace.slug].sort()
    );

    // tvOnly for a country with only INT fallback
    const tvUs = getCalendarRaces({ tvOnly: true, tvCountry: "US" }, db);
    expect(tvUs.items.map((r) => r.slug)).toEqual([seed.cxRace.slug]);

    // Search + pagination
    const searched = getCalendarRaces(
      { search: "siena", discipline: "road", gender: "women" },
      db
    );
    expect(searched.total).toBe(1);
    expect(searched.items[0].slug).toBe(seed.womenRace.slug);

    const paged = getCalendarRaces({ limit: 2, offset: 1 }, db);
    expect(paged.items).toHaveLength(2);
    expect(paged.total).toBe(7);
    expect(paged.limit).toBe(2);
    expect(paged.offset).toBe(1);
  });

  it("returns finished races with podiums and winnerName fallback in getResultsRaces", () => {
    const seed = seedRichDataset(db);

    const allFinished = getResultsRaces({}, db);
    expect(allFinished.total).toBe(2);
    expect(allFinished.items.map((r) => r.slug)).not.toContain(
      seed.cancelledRace.slug
    );

    const msr = allFinished.items.find(
      (r) => r.slug === seed.finishedOneDay.slug
    );
    expect(msr?.podium).toHaveLength(2);
    expect(msr?.podium[1].riderName).toBe("Tadej Pogačar");

    // Race with winnerName but zero race_results rows gets synthetic 1st-place podium
    const omloop = allFinished.items.find(
      (r) => r.slug === seed.finishedFallbackWinner.slug
    );
    expect(omloop?.podium).toHaveLength(1);
    expect(omloop?.podium[0].riderName).toBe("Demi Vollering");

    // Filter by gender + search
    const womenOnly = getResultsRaces(
      { gender: "women", search: "Vollering" },
      db
    );
    expect(womenOnly.total).toBe(1);
    expect(womenOnly.items[0].slug).toBe(seed.finishedFallbackWinner.slug);
  });

  it("loads full race details including stages, profiles, classifications, startlist, favorites, history, TV, and liveEvent", () => {
    const seed = seedRichDataset(db);
    addWatchlistItem(
      {
        entityType: "race",
        entitySlug: seed.tdfRace.slug,
        entityName: seed.tdfRace.name,
      },
      db
    );

    const detail = getRaceDetailBySlug(seed.tdfRace.slug, db);
    expect(detail).not.toBeNull();
    expect(detail!.race.slug).toBe(seed.tdfRace.slug);
    expect(detail!.stages).toHaveLength(2);
    expect(detail!.stages[0].stageNumber).toBe("1");
    expect(detail!.stages[0].profilePoints).toHaveLength(3);
    expect(detail!.stages[0].profilePoints[1].label).toBe("Côte de Cassel");

    expect(detail!.availableClassifications).toEqual(["stage", "gc"]);
    expect(detail!.resultsByClassification.gc).toHaveLength(1);
    expect(detail!.stageResultsByStageId[seed.stage1.id]).toHaveLength(1);

    expect(detail!.startlist).toHaveLength(2);
    expect(detail!.favorites).toHaveLength(2);
    expect(detail!.favorites[0].favoriteStars).toBe(5);
    expect(detail!.favorites[0].riderName).toBe("Tadej Pogačar");

    expect(detail!.history).toHaveLength(2);
    expect(detail!.history[0].year).toBe(2024);
    expect(detail!.tvBroadcasts).toHaveLength(1);
    expect(detail!.liveEvent?.status).toBe("live");
    expect(detail!.liveEvent?.trackerLinks).toHaveLength(1);
    expect(detail!.isWatchlisted).toBe(true);

    expect(getRaceDetailBySlug("does-not-exist", db)).toBeNull();
  });

  it("enforces manual TV CRUD lifecycle and preserves the isManual = 1 invariant", () => {
    const seed = seedRichDataset(db);

    // Create manual broadcast with IOC country code (GER -> DE)
    const created = createManualTvBroadcast(
      {
        raceId: seed.tdfRace.id,
        countryCode: "GER",
        broadcaster: "Discovery+ DE",
        accessType: "stream",
        date: seed.today,
        startTimeUtc: `${seed.today}T12:15:00Z`,
        streamUrl: "https://www.discoveryplus.com/de",
        notes: "Werbefreier Stream",
      },
      db
    );
    expect(created.isManual).toBe(true);
    expect(created.countryCode).toBe("DE");
    expect(created.countryName).toBe("Deutschland");
    expect(created.source).toBe("manual");

    // Verify TV schedule filters
    const scheduleDe = getTvSchedule(
      { countryCode: "DE", accessType: "stream", search: "Discovery+" },
      db
    );
    expect(scheduleDe.total).toBe(1);
    expect(scheduleDe.items[0].id).toBe(created.id);
    expect(scheduleDe.items[0].raceSlug).toBe(seed.tdfRace.slug);

    // Updating an auto-synced broadcast (isManual = 0) MUST promote it to isManual = 1
    expect(seed.autoBroadcastDe.isManual).toBe(0);
    const promoted = updateTvBroadcast(
      seed.autoBroadcastDe.id,
      {
        broadcaster: "ARD Das Erste HD",
        notes: "Manuell korrigierte Startzeit",
      },
      db
    );
    expect(promoted).not.toBeNull();
    expect(promoted!.broadcaster).toBe("ARD Das Erste HD");
    expect(promoted!.isManual).toBe(true);

    // Update non-existent returns null
    expect(updateTvBroadcast(999999, { broadcaster: "Nope" }, db)).toBeNull();

    // Delete works and second delete returns false
    expect(deleteTvBroadcast(created.id, db)).toBe(true);
    expect(deleteTvBroadcast(created.id, db)).toBe(false);
  });

  it("queries riders and rider details across road and cyclocross disciplines", () => {
    const seed = seedRichDataset(db);

    const allRiders = getRiders({}, db);
    expect(allRiders.total).toBe(3);

    const cxRiders = getRiders({ discipline: "cyclocross" }, db);
    expect(cxRiders.total).toBe(1);
    expect(cxRiders.items[0].slug).toBe(seed.mvdp.slug);

    const byTeam = getRiders({ teamSlug: seed.uaeTeam.slug }, db);
    expect(byTeam.total).toBe(1);
    expect(byTeam.items[0].slug).toBe(seed.pogacar.slug);

    const byNationality = getRiders({ nationality: "SLO" }, db);
    expect(byNationality.total).toBe(1);
    expect(byNationality.items[0].nationality).toBe("SI");

    const unknownTeam = getRiders({ teamSlug: "non-existent-team" }, db);
    expect(unknownTeam.total).toBe(0);

    const detail = getRiderDetailBySlug(seed.pogacar.slug, db);
    expect(detail).not.toBeNull();
    expect(detail!.team?.slug).toBe(seed.uaeTeam.slug);
    expect(detail!.rider.palmares).toHaveLength(1);
    expect(detail!.results.length).toBeGreaterThanOrEqual(2);
    expect(detail!.upcomingRaces.map((r) => r.slug)).toContain(seed.tdfRace.slug);
    expect(detail!.isWatchlisted).toBe(false);

    expect(getRiderDetailBySlug("unknown-rider", db)).toBeNull();
  });

  it("queries teams with computed roster counts and team details", () => {
    const seed = seedRichDataset(db);

    const roadMenTeams = getTeams(
      { discipline: "road", gender: "men", category: "WT" },
      db
    );
    expect(roadMenTeams.total).toBe(1);
    expect(roadMenTeams.items[0].slug).toBe(seed.uaeTeam.slug);
    expect(roadMenTeams.items[0].rosterCount).toBe(1);

    const detail = getTeamDetailBySlug(seed.alpecinTeam.slug, db);
    expect(detail).not.toBeNull();
    expect(detail!.roster).toHaveLength(1);
    expect(detail!.roster[0].slug).toBe(seed.mvdp.slug);
    expect(detail!.recentWins).toHaveLength(1);
    expect(detail!.recentWins[0].raceSlug).toBe(seed.finishedOneDay.slug);
    expect(detail!.upcomingRaces.map((r) => r.slug).sort()).toEqual(
      [seed.tdfRace.slug, seed.cxRace.slug].sort()
    );

    expect(getTeamDetailBySlug("missing-team", db)).toBeNull();
  });

  it("returns latest UCI rankings snapshot with rankDelta and search", () => {
    seedRichDataset(db);

    const roadMen = getUciRankings(
      { discipline: "road", gender: "men", rankingType: "individual" },
      db
    );
    expect(roadMen.snapshotDate).toBe("2026-02-01");
    expect(roadMen.total).toBe(2);
    expect(roadMen.items[0].entityName).toBe("Tadej Pogačar");
    expect(roadMen.items[0].rankDelta).toBe(1); // prevRank 2 -> rank 1 = +1
    expect(roadMen.items[1].rankDelta).toBe(-1); // prevRank 1 -> rank 2 = -1

    const filtered = getUciRankings(
      { discipline: "road", gender: "men", search: "van der Poel" },
      db
    );
    expect(filtered.total).toBe(1);
    expect(filtered.items[0].rank).toBe(2);

    const empty = getUciRankings(
      { discipline: "cyclocross", gender: "women", rankingType: "nation" },
      db
    );
    expect(empty.items).toEqual([]);
    expect(empty.snapshotDate).toBeNull();
  });

  it("builds Live Hub payload grouped by status with linked broadcasts and today/tomorrow races", () => {
    const seed = seedRichDataset(db);

    const liveHub = getLiveHubData(db);
    expect(liveHub.today).toBe(seed.today);
    expect(liveHub.tomorrow).toBe(seed.tomorrow);
    expect(liveHub.liveNow).toHaveLength(1);
    expect(liveHub.liveNow[0].raceSlug).toBe(seed.tdfRace.slug);
    expect(liveHub.liveNow[0].broadcasts).toHaveLength(1);
    expect(liveHub.startingToday).toHaveLength(1);
    expect(liveHub.finishedToday).toHaveLength(1);
    expect(liveHub.todayRaces.map((r) => r.slug)).toContain(seed.tdfRace.slug);
    expect(liveHub.tomorrowRaces.map((r) => r.slug)).toContain(seed.cxRace.slug);
    expect(liveHub.counts.live).toBe(1);
    expect(liveHub.counts.today).toBeGreaterThanOrEqual(1);
    expect(liveHub.counts.tomorrow).toBeGreaterThanOrEqual(1);
  });

  it("executes globalSearch across races, riders, teams, and TV broadcasts", () => {
    seedRichDataset(db);

    const empty = globalSearch("   ", 8, db);
    expect(empty.totalCount).toBe(0);

    const tdfSearch = globalSearch("Tour de France", 8, db);
    expect(tdfSearch.races.length).toBeGreaterThanOrEqual(1);
    expect(tdfSearch.races[0].name).toBe("Tour de France");
    expect(tdfSearch.broadcasts.length).toBeGreaterThanOrEqual(1);

    const teamCodeSearch = globalSearch("UAD", 8, db);
    expect(teamCodeSearch.teams).toHaveLength(1);
    expect(teamCodeSearch.teams[0].code).toBe("UAD");

    const riderSearch = globalSearch("Pogačar", 8, db);
    expect(riderSearch.riders).toHaveLength(1);
    expect(riderSearch.riders[0].slug).toBe("tadej-pogacar");

    // SQL wildcard characters should be escaped literally
    const wildcardSearch = globalSearch("%_%", 8, db);
    expect(wildcardSearch.totalCount).toBe(0);
  });

  it("handles Watchlist add, duplicate upsert, remove, and enrichment", () => {
    const seed = seedRichDataset(db);

    const first = addWatchlistItem(
      {
        entityType: "rider",
        entitySlug: seed.pogacar.slug,
        entityName: "Tadej Pogacar",
        meta: { note: "initial" },
      },
      db
    );
    expect(isInWatchlist("rider", seed.pogacar.slug, db)).toBe(true);

    // Duplicate add updates cleanly instead of inserting a second row
    const updated = addWatchlistItem(
      {
        entityType: "rider",
        entitySlug: seed.pogacar.slug,
        entityName: "Tadej Pogačar",
        meta: { note: "updated" },
      },
      db
    );
    expect(updated.id).toBe(first.id);
    expect(updated.entityName).toBe("Tadej Pogačar");
    expect(updated.meta).toEqual({ note: "updated" });
    expect(getWatchlist(db)).toHaveLength(1);

    addWatchlistItem(
      {
        entityType: "race",
        entitySlug: seed.tdfRace.slug,
        entityName: seed.tdfRace.name,
      },
      db
    );
    addWatchlistItem(
      {
        entityType: "team",
        entitySlug: seed.alpecinTeam.slug,
        entityName: seed.alpecinTeam.name,
      },
      db
    );

    const enriched = getEnrichedWatchlist(db, "DE");
    expect(enriched).toHaveLength(3);

    const watchedRace = enriched.find((i) => i.entityType === "race");
    expect(watchedRace?.race?.slug).toBe(seed.tdfRace.slug);
    expect(watchedRace?.race?.countryBroadcasts).toHaveLength(1);

    const watchedRider = enriched.find((i) => i.entityType === "rider");
    expect(watchedRider?.rider?.slug).toBe(seed.pogacar.slug);
    expect(watchedRider?.upcomingRaces.length).toBeGreaterThanOrEqual(1);
    expect(watchedRider?.recentResults.length).toBeGreaterThanOrEqual(1);

    const watchedTeam = enriched.find((i) => i.entityType === "team");
    expect(watchedTeam?.team?.slug).toBe(seed.alpecinTeam.slug);
    expect(watchedTeam?.upcomingRaces.length).toBeGreaterThanOrEqual(1);
    expect(watchedTeam?.recentResults.length).toBeGreaterThanOrEqual(1);

    expect(removeWatchlistItem("rider", seed.pogacar.slug, db)).toBe(true);
    expect(removeWatchlistItem("rider", seed.pogacar.slug, db)).toBe(false);
    expect(isInWatchlist("rider", seed.pogacar.slug, db)).toBe(false);
  });

  it("persists and normalizes app preferences via updatePreferences", () => {
    const updated = updatePreferences(
      {
        language: "en",
        theme: "dark",
        defaultTvCountry: "SUI",
        timezone: "Europe/Zurich",
        syncIntervalHours: 12,
      },
      db
    );

    expect(updated).toEqual({
      language: "en",
      theme: "dark",
      defaultTvCountry: "CH",
      timezone: "Europe/Zurich",
      syncIntervalHours: 12,
    });

    // Clamping upper/lower bounds on syncIntervalHours
    const clampedHigh = updatePreferences({ syncIntervalHours: 999 }, db);
    expect(clampedHigh.syncIntervalHours).toBe(168);

    const clampedLow = updatePreferences({ syncIntervalHours: 0 }, db);
    expect(clampedLow.syncIntervalHours).toBe(1);
  });

  it("aggregates source health and recent runs in getSyncStatus", () => {
    seedRichDataset(db);

    const status = getSyncStatus(db);
    expect(status.isRunning).toBe(false);
    expect(status.recentRuns).toHaveLength(3);
    expect(status.sources).toHaveLength(2);

    const domestique = status.sources.find((s) => s.sourceKey === "domestique");
    expect(domestique?.lastStatus).toBe("error");
    expect(domestique?.errorCount).toBe(1);
    expect(domestique?.totalRuns).toBe(2);
    expect(domestique?.lastSuccessAt).toBe("2026-02-01T05:00:05.000Z");
    expect(domestique?.lastErrorMessage).toBe("HTTP 503 upstream timeout");

    const uci = status.sources.find((s) => s.sourceKey === "uci");
    expect(uci?.lastStatus).toBe("success");
    expect(uci?.errorCount).toBe(0);
    expect(status.counts.races).toBe(7);
    expect(status.counts.tvBroadcasts).toBe(3);
  });
});
