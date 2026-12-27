import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  createDbForTesting,
  resetDbForTesting,
  setDbForTesting,
  type AppDatabase,
} from "@/db";
import { races, riders, teams, tvBroadcasts, uciRankings } from "@/db/schema";
import { getTodayIso } from "@/lib/format";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getDashboard } from "@/app/api/dashboard/route";
import { GET as getCalendar } from "@/app/api/calendar/route";
import { GET as getResults } from "@/app/api/results/route";
import { GET as getRaceDetail } from "@/app/api/races/[slug]/route";
import { GET as getRidersRoute } from "@/app/api/riders/route";
import { GET as getRiderDetail } from "@/app/api/riders/[slug]/route";
import { GET as getTeamsRoute } from "@/app/api/teams/route";
import { GET as getTeamDetail } from "@/app/api/teams/[slug]/route";
import { GET as getRankings } from "@/app/api/rankings/route";
import { GET as getLive } from "@/app/api/live/route";
import { GET as getSearch } from "@/app/api/search/route";
import { GET as getSyncStatusRoute } from "@/app/api/sync/status/route";
import { GET as getTv, POST as postTv } from "@/app/api/tv/route";
import { PATCH as patchTv, DELETE as deleteTv } from "@/app/api/tv/[id]/route";
import {
  GET as getWatchlistRoute,
  POST as postWatchlist,
  DELETE as deleteWatchlist,
} from "@/app/api/watchlist/route";
import {
  GET as getPreferencesRoute,
  PATCH as patchPreferences,
} from "@/app/api/preferences/route";

function jsonRequest(url: string, method: string, body?: unknown): NextRequest {
  return new NextRequest(url, {
    method,
    headers: { "Content-Type": "application/json" },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
}

function assertNoStore(res: Response): void {
  expect(res.headers.get("cache-control")).toContain("no-store");
}

function seedApiFixtures(db: AppDatabase) {
  const today = getTodayIso("Europe/Berlin");
  const season = Number(today.slice(0, 4));

  const team = db
    .insert(teams)
    .values({
      slug: "visma-lease-a-bike",
      name: "Team Visma | Lease a Bike",
      code: "TVL",
      discipline: "road",
      gender: "men",
      category: "WT",
      countryCode: "NL",
      season,
      uciRank: 2,
      uciPoints: 24100,
    })
    .returning()
    .get();

  const rider = db
    .insert(riders)
    .values({
      slug: "jonas-vingegaard",
      fullName: "Jonas Vingegaard",
      nationality: "DK",
      gender: "men",
      teamId: team.id,
      teamName: team.name,
      disciplines: "road",
      uciRoadRank: 2,
      uciRoadPoints: 8200,
      careerWins: 38,
    })
    .returning()
    .get();

  const race = db
    .insert(races)
    .values({
      slug: `paris-roubaix-${season}`,
      seriesSlug: "paris-roubaix",
      name: "Paris-Roubaix",
      season,
      discipline: "road",
      gender: "men",
      ageCategory: "elite",
      uciClass: "1.UWT",
      countryCode: "FR",
      countryName: "Frankreich",
      location: "Compiègne – Roubaix",
      startDate: today,
      endDate: today,
      status: "upcoming",
    })
    .returning()
    .get();

  const finishedRace = db
    .insert(races)
    .values({
      slug: `strade-bianche-${season}`,
      seriesSlug: "strade-bianche",
      name: "Strade Bianche",
      season,
      discipline: "road",
      gender: "men",
      ageCategory: "elite",
      uciClass: "1.UWT",
      countryCode: "IT",
      countryName: "Italien",
      startDate: "2025-03-08",
      endDate: "2025-03-08",
      status: "finished",
      winnerName: "Tadej Pogačar",
      winnerSlug: "tadej-pogacar",
    })
    .returning()
    .get();

  const autoBroadcast = db
    .insert(tvBroadcasts)
    .values({
      raceId: race.id,
      countryCode: "DE",
      countryName: "Deutschland",
      broadcaster: "Eurosport 1",
      accessType: "free",
      date: today,
      source: "radsport-news",
      isManual: 0,
    })
    .returning()
    .get();

  db.insert(uciRankings)
    .values({
      discipline: "road",
      gender: "men",
      rankingType: "individual",
      rank: 1,
      prevRank: 1,
      entityName: "Jonas Vingegaard",
      entitySlug: rider.slug,
      nationality: "DK",
      teamName: team.name,
      points: 8200,
      snapshotDate: today,
    })
    .run();

  return { today, season, team, rider, race, finishedRace, autoBroadcast };
}

describe("Next.js API Route Handlers", () => {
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

  it("GET /api/health returns 200 with DB counts and Cache-Control: no-store", async () => {
    seedApiFixtures(db);

    const res = await getHealth();
    expect(res.status).toBe(200);
    assertNoStore(res);

    const payload = await res.json();
    expect(payload.status).toBe("ok");
    expect(typeof payload.timestamp).toBe("string");
    expect(payload.dbCounts.races).toBe(2);
    expect(payload.dbCounts.riders).toBe(1);
    expect(payload.dbCounts.teams).toBe(1);
    expect(payload.dbCounts.tvBroadcasts).toBe(1);
  });

  it("GET read endpoints return 200 (and 404 for missing detail slugs) with Cache-Control: no-store", async () => {
    const seed = seedApiFixtures(db);

    // Dashboard
    const dashRes = await getDashboard(
      new NextRequest("http://localhost:3000/api/dashboard?countryCode=DE")
    );
    expect(dashRes.status).toBe(200);
    assertNoStore(dashRes);
    const dashBody = await dashRes.json();
    expect(dashBody.countryCode).toBe("DE");
    expect(dashBody.upcomingRaces.length).toBeGreaterThanOrEqual(1);

    // Calendar with filters
    const calRes = await getCalendar(
      new NextRequest(
        `http://localhost:3000/api/calendar?discipline=road&tvOnly=true&tvCountry=DE&season=${seed.season}`
      )
    );
    expect(calRes.status).toBe(200);
    assertNoStore(calRes);
    const calBody = await calRes.json();
    expect(calBody.total).toBe(1);
    expect(calBody.items[0].slug).toBe(seed.race.slug);

    // Results
    const resArchive = await getResults(
      new NextRequest("http://localhost:3000/api/results?discipline=road")
    );
    expect(resArchive.status).toBe(200);
    assertNoStore(resArchive);
    const resArchiveBody = await resArchive.json();
    expect(resArchiveBody.total).toBe(1);
    expect(resArchiveBody.items[0].slug).toBe(seed.finishedRace.slug);

    // Race Detail 200 & 404 & 400
    const raceOk = await getRaceDetail(
      new NextRequest(`http://localhost:3000/api/races/${seed.race.slug}`),
      { params: Promise.resolve({ slug: seed.race.slug }) }
    );
    expect(raceOk.status).toBe(200);
    assertNoStore(raceOk);
    expect((await raceOk.json()).race.name).toBe("Paris-Roubaix");

    const raceMissing = await getRaceDetail(
      new NextRequest("http://localhost:3000/api/races/does-not-exist"),
      { params: Promise.resolve({ slug: "does-not-exist" }) }
    );
    expect(raceMissing.status).toBe(404);
    assertNoStore(raceMissing);

    const raceBlank = await getRaceDetail(
      new NextRequest("http://localhost:3000/api/races/%20"),
      { params: Promise.resolve({ slug: "   " }) }
    );
    expect(raceBlank.status).toBe(400);
    assertNoStore(raceBlank);

    // Riders list + detail 200/404
    const ridersRes = await getRidersRoute(
      new NextRequest("http://localhost:3000/api/riders?nationality=DEN")
    );
    expect(ridersRes.status).toBe(200);
    assertNoStore(ridersRes);
    expect((await ridersRes.json()).total).toBe(1);

    const riderOk = await getRiderDetail(
      new NextRequest(`http://localhost:3000/api/riders/${seed.rider.slug}`),
      { params: Promise.resolve({ slug: seed.rider.slug }) }
    );
    expect(riderOk.status).toBe(200);
    assertNoStore(riderOk);

    const riderMissing = await getRiderDetail(
      new NextRequest("http://localhost:3000/api/riders/ghost-rider"),
      { params: Promise.resolve({ slug: "ghost-rider" }) }
    );
    expect(riderMissing.status).toBe(404);
    assertNoStore(riderMissing);

    // Teams list + detail 200/404
    const teamsRes = await getTeamsRoute(
      new NextRequest("http://localhost:3000/api/teams?search=TVL")
    );
    expect(teamsRes.status).toBe(200);
    assertNoStore(teamsRes);
    expect((await teamsRes.json()).total).toBe(1);

    const teamOk = await getTeamDetail(
      new NextRequest(`http://localhost:3000/api/teams/${seed.team.slug}`),
      { params: Promise.resolve({ slug: seed.team.slug }) }
    );
    expect(teamOk.status).toBe(200);
    assertNoStore(teamOk);

    const teamMissing = await getTeamDetail(
      new NextRequest("http://localhost:3000/api/teams/unknown-squad"),
      { params: Promise.resolve({ slug: "unknown-squad" }) }
    );
    expect(teamMissing.status).toBe(404);
    assertNoStore(teamMissing);

    // Rankings, Live, Search, Sync Status
    const rankRes = await getRankings(
      new NextRequest("http://localhost:3000/api/rankings?discipline=road&gender=men")
    );
    expect(rankRes.status).toBe(200);
    assertNoStore(rankRes);
    expect((await rankRes.json()).total).toBe(1);

    const liveRes = await getLive();
    expect(liveRes.status).toBe(200);
    assertNoStore(liveRes);

    const searchRes = await getSearch(
      new NextRequest("http://localhost:3000/api/search?q=Roubaix&limit=5")
    );
    expect(searchRes.status).toBe(200);
    assertNoStore(searchRes);
    expect((await searchRes.json()).races).toHaveLength(1);

    const syncRes = await getSyncStatusRoute();
    expect(syncRes.status).toBe(200);
    assertNoStore(syncRes);
    expect((await syncRes.json()).counts.races).toBe(2);
  });

  it("handles full manual TV broadcast CRUD lifecycle via /api/tv and /api/tv/[id]", async () => {
    const seed = seedApiFixtures(db);

    // POST 201
    const createRes = await postTv(
      jsonRequest("http://localhost:3000/api/tv", "POST", {
        raceId: seed.race.id,
        countryCode: "CH",
        broadcaster: "SRF zwei",
        accessType: "free",
        date: seed.today,
        startTimeUtc: `${seed.today}T13:00:00Z`,
        streamUrl: "https://www.srf.ch/sport",
        notes: "Live-Übertragung ab Arenberg",
      })
    );
    expect(createRes.status).toBe(201);
    assertNoStore(createRes);
    const created = await createRes.json();
    expect(created.id).toBeTypeOf("number");
    expect(created.countryCode).toBe("CH");
    expect(created.isManual).toBe(true);

    // GET finds newly created entry
    const listRes = await getTv(
      new NextRequest("http://localhost:3000/api/tv?countryCode=CH&includePast=true")
    );
    expect(listRes.status).toBe(200);
    assertNoStore(listRes);
    const listBody = await listRes.json();
    expect(listBody.total).toBe(1);
    expect(listBody.items[0].broadcaster).toBe("SRF zwei");

    // PATCH auto-synced broadcast updates & promotes isManual = true
    const patchRes = await patchTv(
      jsonRequest(`http://localhost:3000/api/tv/${seed.autoBroadcast.id}`, "PATCH", {
        broadcaster: "Eurosport 1 HD",
        accessType: "freemium",
        guideUrl: "https://www.eurosport.de/tv-programm",
      }),
      { params: Promise.resolve({ id: String(seed.autoBroadcast.id) }) }
    );
    expect(patchRes.status).toBe(200);
    assertNoStore(patchRes);
    const patched = await patchRes.json();
    expect(patched.broadcaster).toBe("Eurosport 1 HD");
    expect(patched.accessType).toBe("freemium");
    expect(patched.isManual).toBe(true);

    // DELETE 200, then DELETE again -> 404
    const delRes = await deleteTv(
      new NextRequest(`http://localhost:3000/api/tv/${created.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(delRes.status).toBe(200);
    assertNoStore(delRes);
    expect((await delRes.json()).deleted).toBe(true);

    const delAgain = await deleteTv(
      new NextRequest(`http://localhost:3000/api/tv/${created.id}`, {
        method: "DELETE",
      }),
      { params: Promise.resolve({ id: String(created.id) }) }
    );
    expect(delAgain.status).toBe(404);
    assertNoStore(delAgain);
  });

  it("rejects invalid TV payloads and IDs with 400 / 404", async () => {
    const seed = seedApiFixtures(db);

    // Invalid URL protocol (javascript:)
    const badUrl = await postTv(
      jsonRequest("http://localhost:3000/api/tv", "POST", {
        countryCode: "DE",
        broadcaster: "TestTV",
        date: seed.today,
        streamUrl: "javascript:alert(1)",
      })
    );
    expect(badUrl.status).toBe(400);
    assertNoStore(badUrl);
    expect((await badUrl.json()).details).toBeDefined();

    // Invalid date format
    const badDate = await postTv(
      jsonRequest("http://localhost:3000/api/tv", "POST", {
        countryCode: "DE",
        broadcaster: "TestTV",
        date: "12.04.2026",
      })
    );
    expect(badDate.status).toBe(400);
    assertNoStore(badDate);

    // Missing required broadcaster
    const missingField = await postTv(
      jsonRequest("http://localhost:3000/api/tv", "POST", {
        countryCode: "DE",
        date: seed.today,
      })
    );
    expect(missingField.status).toBe(400);
    assertNoStore(missingField);

    // Malformed JSON
    const malformedJson = await postTv(
      new NextRequest("http://localhost:3000/api/tv", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: "{bad-json",
      })
    );
    expect(malformedJson.status).toBe(400);
    assertNoStore(malformedJson);

    // PATCH invalid ID
    const badId = await patchTv(
      jsonRequest("http://localhost:3000/api/tv/abc", "PATCH", {
        broadcaster: "ZDF",
      }),
      { params: Promise.resolve({ id: "abc" }) }
    );
    expect(badId.status).toBe(400);
    assertNoStore(badId);

    // PATCH unknown extra key rejected by .strict()
    const extraKey = await patchTv(
      jsonRequest(`http://localhost:3000/api/tv/${seed.autoBroadcast.id}`, "PATCH", {
        broadcaster: "ZDF",
        unknownField: "nope",
      }),
      { params: Promise.resolve({ id: String(seed.autoBroadcast.id) }) }
    );
    expect(extraKey.status).toBe(400);
    assertNoStore(extraKey);

    // PATCH nonexistent ID -> 404
    const patchMissing = await patchTv(
      jsonRequest("http://localhost:3000/api/tv/99999", "PATCH", {
        broadcaster: "ZDF",
      }),
      { params: Promise.resolve({ id: "99999" }) }
    );
    expect(patchMissing.status).toBe(404);
    assertNoStore(patchMissing);

    // DELETE invalid ID -> 400
    const delBadId = await deleteTv(
      new NextRequest("http://localhost:3000/api/tv/0", { method: "DELETE" }),
      { params: Promise.resolve({ id: "0" }) }
    );
    expect(delBadId.status).toBe(400);
    assertNoStore(delBadId);
  });

  it("handles Watchlist POST/GET/DELETE lifecycle and validation errors", async () => {
    const seed = seedApiFixtures(db);

    // Add race & rider
    const addRace = await postWatchlist(
      jsonRequest("http://localhost:3000/api/watchlist", "POST", {
        entityType: "race",
        entitySlug: seed.race.slug,
        entityName: seed.race.name,
      })
    );
    expect(addRace.status).toBe(201);
    assertNoStore(addRace);

    const addRider = await postWatchlist(
      jsonRequest("http://localhost:3000/api/watchlist", "POST", {
        entityType: "rider",
        entitySlug: seed.rider.slug,
        entityName: seed.rider.fullName,
      })
    );
    expect(addRider.status).toBe(201);

    // GET enriched watchlist
    const listRes = await getWatchlistRoute(
      new NextRequest("http://localhost:3000/api/watchlist?countryCode=DE")
    );
    expect(listRes.status).toBe(200);
    assertNoStore(listRes);
    const listBody = await listRes.json();
    expect(listBody.total).toBe(2);

    // DELETE via query params
    const delByQuery = await deleteWatchlist(
      new NextRequest(
        `http://localhost:3000/api/watchlist?entityType=race&entitySlug=${seed.race.slug}`,
        { method: "DELETE" }
      )
    );
    expect(delByQuery.status).toBe(200);
    assertNoStore(delByQuery);

    // DELETE via JSON body
    const delByBody = await deleteWatchlist(
      jsonRequest("http://localhost:3000/api/watchlist", "DELETE", {
        entityType: "rider",
        entitySlug: seed.rider.slug,
      })
    );
    expect(delByBody.status).toBe(200);

    // DELETE missing -> 404
    const delMissing = await deleteWatchlist(
      new NextRequest(
        "http://localhost:3000/api/watchlist?entityType=team&entitySlug=missing",
        { method: "DELETE" }
      )
    );
    expect(delMissing.status).toBe(404);
    assertNoStore(delMissing);

    // Invalid entityType -> 400
    const badPost = await postWatchlist(
      jsonRequest("http://localhost:3000/api/watchlist", "POST", {
        entityType: "stage",
        entitySlug: "stage-1",
        entityName: "Stage 1",
      })
    );
    expect(badPost.status).toBe(400);
    assertNoStore(badPost);
  });

  it("persists Preferences and validates IANA timezones, enums, and bounds", async () => {
    const initial = await getPreferencesRoute();
    expect(initial.status).toBe(200);
    assertNoStore(initial);
    expect(await initial.json()).toEqual({
      language: "de",
      theme: "system",
      defaultTvCountry: "DE",
      timezone: "Europe/Berlin",
      syncIntervalHours: 6,
    });

    // Valid PATCH
    const updated = await patchPreferences(
      jsonRequest("http://localhost:3000/api/preferences", "PATCH", {
        language: "en",
        theme: "dark",
        defaultTvCountry: "AUT",
        timezone: "Europe/Vienna",
        syncIntervalHours: "12",
      })
    );
    expect(updated.status).toBe(200);
    assertNoStore(updated);
    expect(await updated.json()).toEqual({
      language: "en",
      theme: "dark",
      defaultTvCountry: "AT",
      timezone: "Europe/Vienna",
      syncIntervalHours: 12,
    });

    // Reload via GET confirms persistence
    const reloaded = await getPreferencesRoute();
    expect((await reloaded.json()).timezone).toBe("Europe/Vienna");

    // Reject invalid IANA timezone
    const badTz = await patchPreferences(
      jsonRequest("http://localhost:3000/api/preferences", "PATCH", {
        timezone: "Mars/Olympus_Mons",
      })
    );
    expect(badTz.status).toBe(400);
    assertNoStore(badTz);

    // Reject unsupported language
    const badLang = await patchPreferences(
      jsonRequest("http://localhost:3000/api/preferences", "PATCH", {
        language: "fr",
      })
    );
    expect(badLang.status).toBe(400);

    // Reject out-of-range syncIntervalHours
    const badInterval = await patchPreferences(
      jsonRequest("http://localhost:3000/api/preferences", "PATCH", {
        syncIntervalHours: 200,
      })
    );
    expect(badInterval.status).toBe(400);

    // Reject unknown field (.strict())
    const unknownKey = await patchPreferences(
      jsonRequest("http://localhost:3000/api/preferences", "PATCH", {
        hackerFlag: true,
      })
    );
    expect(unknownKey.status).toBe(400);
  });
});
