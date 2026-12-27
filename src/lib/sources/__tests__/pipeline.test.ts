import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDbForTesting, type AppDatabase } from "@/db";
import { liveEvents, raceResults, races, teams, tvBroadcasts } from "@/db/schema";
import { createManualTvBroadcast } from "@/db/queries";
import {
  assertUrlAllowed,
  extractJsVarJson,
  HttpGuardError,
} from "../http";
import {
  generateDefaultProfilePoints,
  isValidCountryCode,
  localDateTimeToUtcIso,
  normalizeBroadcasterMeta,
  normalizeProfileType,
  normalizeRiderName,
  parseAspNetDate,
  parseEuropeanInt,
  parseGermanFloat,
  parseRegionToCountryCodes,
  resolveCountryCode,
  upsertRaceNormalized,
  upsertRiderNormalized,
  upsertTeamNormalized,
  upsertTvBroadcastsForSource,
} from "../normalizer";
import {
  normalizeDomResultRow,
  parseDomestiqueHowToWatchHtml,
} from "../adapters/domestique";
import {
  normalizeCx24TimeText,
  parseCx24EventHubHtml,
  parseCx24UciRankingHtml,
} from "../adapters/cyclocross24";
import { parseFirstCyclingTeamsTableHtml } from "../adapters/firstcycling";
import { parseRadsportNewsTvHtml } from "../adapters/radsport-news";
import { cleanupInvalidSyncedRows } from "../sync-engine";

describe("HTTP Guardrails & Balanced JSON Variable Extractor", () => {
  it("blocks Cloudflare-gated FirstCycling routes and 50MB Domestique team pages", () => {
    expect(() =>
      assertUrlAllowed("https://firstcycling.com/ranking.php?uci=1")
    ).toThrow(HttpGuardError);
    expect(() =>
      assertUrlAllowed("https://firstcycling.com/race.php?r=17&y=2026")
    ).toThrow(HttpGuardError);
    expect(() =>
      assertUrlAllowed("https://firstcycling.com/rider.php?r=45992")
    ).toThrow(HttpGuardError);
    expect(() =>
      assertUrlAllowed(
        "https://www.domestiquecycling.com/en/cycling-teams/uae-team-emirates-xrg/"
      )
    ).toThrow(HttpGuardError);

    // Allowed open endpoints
    expect(() =>
      assertUrlAllowed("https://firstcycling.com/races.php?y=2026&t=1")
    ).not.toThrow();
    expect(() =>
      assertUrlAllowed("https://firstcycling.com/teams.php?y=2026&d=1&view=table")
    ).not.toThrow();
    expect(() =>
      assertUrlAllowed("https://firstcycling.com/cyclocross.php?rank=UCI")
    ).not.toThrow();
    expect(() =>
      assertUrlAllowed("https://www.domestiquecycling.com/en/cycling-races/2026/")
    ).not.toThrow();
  });

  it("extracts inline JS JSON vars with escaped quotes, braces, and semicolons inside strings", () => {
    const html = `
      <html><body>
      <script>
        var other = 42;
        var race_calendar = {
          "1": {
            "title": "Tour \\"de\\" France; {Stage 1} [Live]",
            "url": "https:\\/\\/www.domestiquecycling.com\\/en\\/cycling-races\\/tour-de-france\\/2026\\/",
            "nested": [1, 2, {"a": "}; var fake = {}"}]
          }
        };
        var trailing = true;
      </script>
      </body></html>
    `;
    const parsed = extractJsVarJson<
      Record<string, { title: string; url: string; nested: unknown[] }>
    >(html, "race_calendar");
    expect(parsed).not.toBeNull();
    expect(parsed?.["1"].title).toBe('Tour "de" France; {Stage 1} [Live]');
    expect(parsed?.["1"].url).toBe(
      "https://www.domestiquecycling.com/en/cycling-races/tour-de-france/2026/"
    );
    expect(parsed?.["1"].nested).toHaveLength(3);
  });

  it("returns null cleanly when variable is absent", () => {
    expect(extractJsVarJson("<script>var x = 1;</script>", "race_calendar")).toBeNull();
  });
});

describe("Normalizer Helpers", () => {
  it("parses ASP.NET dates and maps .NET MinValue sentinel to null", () => {
    expect(parseAspNetDate("/Date(1792274400000)/")).toBe("2026-10-17");
    expect(parseAspNetDate("/Date(-62135596800000)/")).toBeNull();
    expect(parseAspNetDate("1998-09-21")).toBe("1998-09-21");
  });

  it("converts local CET/CEST race times to exact UTC ISO timestamps", () => {
    // Winter CET (UTC+1) in Europe/Brussels
    expect(
      localDateTimeToUtcIso("2026-12-27", "15:10", "Europe/Brussels")
    ).toBe("2026-12-27T14:10:00.000Z");
    // Summer CEST (UTC+2) in Europe/Berlin
    expect(
      localDateTimeToUtcIso("2026-07-04", "13:30", "Europe/Berlin")
    ).toBe("2026-07-04T11:30:00.000Z");
  });

  it("normalizes SURNAME Firstname and Firstname Lastname to identical canonical slugs", () => {
    const uciPog = normalizeRiderName("POGAČAR Tadej");
    const domPog = normalizeRiderName("Tadej Pogačar");
    expect(uciPog.fullName).toBe("Tadej Pogačar");
    expect(uciPog.slug).toBe("tadej-pogacar");
    expect(domPog.slug).toBe(uciPog.slug);

    const cxMvdp = normalizeRiderName("VAN DER POEL Mathieu");
    const domMvdp = normalizeRiderName("Mathieu van der Poel");
    expect(cxMvdp.fullName).toBe("Mathieu van der Poel");
    expect(cxMvdp.slug).toBe("mathieu-van-der-poel");
    expect(domMvdp.slug).toBe(cxMvdp.slug);

    const cxTibor = normalizeRiderName("DEL GROSSO Tibor");
    expect(cxTibor.slug).toBe("tibor-del-grosso");
  });

  it("parses European thousands separators and German decimal commas", () => {
    expect(parseEuropeanInt("29.446")).toBe(29446);
    expect(parseEuropeanInt("2.077")).toBe(2077);
    expect(parseGermanFloat("144,0 km")).toBe(144);
  });

  it("maps regions and broadcasters cleanly", () => {
    expect(parseRegionToCountryCodes("DACH").map((c) => c.code)).toEqual([
      "DE",
      "AT",
      "CH",
    ]);
    expect(parseRegionToCountryCodes("UK & Ireland").map((c) => c.code)).toEqual([
      "GB",
      "IE",
    ]);
    const sporza = normalizeBroadcasterMeta("Sporza / VRT 1");
    expect(sporza.accessType).toBe("free");
    expect(sporza.defaultCountries).toContain("BE");

    const disco = normalizeBroadcasterMeta("HBO.Max Discovery+");
    expect(disco.accessType).toBe("stream");
    expect(disco.defaultCountries).toContain("DE");
  });

  it("normalizes profile types and generates deterministic elevation curves", () => {
    expect(normalizeProfileType("hills", "road")).toBe("hilly");
    expect(normalizeProfileType("flat", "cyclocross")).toBe("cx");
    const pts = generateDefaultProfilePoints("mountain", 180, 4200);
    expect(pts.length).toBeGreaterThan(10);
    expect(pts[0].km).toBe(0);
    expect(pts[pts.length - 1].km).toBe(180);
  });
});

describe("Cross-Source Deduplication & Manual TV Override Preservation", () => {
  let db: AppDatabase;
  let close: () => void;

  beforeEach(() => {
    const conn = createDbForTesting(":memory:");
    db = conn.db;
    close = conn.close;
  });

  afterEach(() => {
    close();
  });

  it("merges UCI and Cyclocross24 entries for the same CX event into one canonical race", () => {
    const first = upsertRaceNormalized(
      {
        name: "2026-2027 UCI Cyclo-cross World Cup #7, Namur",
        season: 2027,
        discipline: "cyclocross",
        gender: "men",
        ageCategory: "elite",
        uciClass: "CDM",
        countryCode: "BEL",
        location: "Namur",
        startDate: "2026-12-27",
        endDate: "2026-12-27",
        sourceKey: "uci",
        sourceUrl: "https://www.uci.org/competition-details/2027/CRO/79210",
        extraSourceUrls: { uciEventCode: "79210" },
      },
      db
    );

    const second = upsertRaceNormalized(
      {
        name: "UCI World Cup Namur",
        season: 2027,
        discipline: "cyclocross",
        gender: "men",
        ageCategory: "elite",
        uciClass: "CDM",
        countryCode: "BE",
        startDate: "2026-12-27",
        endDate: "2026-12-27",
        liveTimingUrl:
          "https://prod.chronorace.be/angular/results.html#/uci/event/20261227_cro/CRO/ME/xco/ME/ov",
        sourceKey: "cyclocross24",
        sourceUrl: "https://cyclocross24.com/race/18703/",
        extraSourceUrls: {
          cyclocross24EventUrl: "https://cyclocross24.com/race/namur/",
          cx24RaceId: "18703",
        },
      },
      db
    );

    expect(first.created).toBe(true);
    expect(second.created).toBe(false);
    expect(second.race.id).toBe(first.race.id);
    expect(second.race.name).toBe("UCI World Cup Namur");
    expect(second.race.liveTimingUrl).toContain("chronorace.be");

    const allRaces = db.select().from(races).all();
    expect(allRaces).toHaveLength(1);
    const urls = JSON.parse(allRaces[0].sourceUrlsJson ?? "{}");
    expect(urls.uci).toContain("79210");
    expect(urls.cyclocross24).toContain("18703");
    expect(urls.cyclocross24EventUrl).toContain("/race/namur/");
  });

  it("merges multi-discipline riders cleanly (road + cyclocross)", () => {
    upsertRiderNormalized(
      {
        fullName: "VAN DER POEL Mathieu",
        nationality: "NED",
        gender: "men",
        discipline: "road",
        uciRoadRank: 4,
        uciRoadPoints: 4500,
        sourceKey: "uci",
      },
      db
    );

    const merged = upsertRiderNormalized(
      {
        fullName: "Mathieu van der Poel",
        nationality: "NL",
        gender: "men",
        discipline: "cyclocross",
        uciCxRank: 1,
        uciCxPoints: 2200,
        sourceKey: "cyclocross24",
      },
      db
    );

    expect(merged?.created).toBe(false);
    expect(merged?.rider.disciplines).toBe("cyclocross,road");
    expect(merged?.rider.uciRoadRank).toBe(4);
    expect(merged?.rider.uciCxRank).toBe(1);

    // National team from Championships must NOT overwrite pro trade team
    upsertRiderNormalized(
      {
        fullName: "Demi Vollering",
        nationality: "NL",
        gender: "women",
        teamName: "FDJ United-SUEZ",
        discipline: "road",
        uciRoadRank: 1,
        sourceKey: "uci",
      },
      db
    );
    const afterNat = upsertRiderNormalized(
      {
        fullName: "Demi Vollering",
        nationality: "NL",
        gender: "women",
        teamName: "Netherlands",
        discipline: "road",
        uciRoadRank: 2,
        preserveExistingUciRank: true,
        sourceKey: "domestique",
      },
      db
    );
    expect(afterNat?.rider.teamName).toBe("FDJ United-SUEZ");
    expect(afterNat?.rider.uciRoadRank).toBe(1);
  });

  it("preserves isManual = 1 TV broadcasts when automated source re-syncs", () => {
    const { race } = upsertRaceNormalized(
      {
        name: "Il Lombardia",
        season: 2026,
        discipline: "road",
        gender: "men",
        startDate: "2026-10-10",
        endDate: "2026-10-10",
        sourceKey: "domestique",
      },
      db
    );

    // User creates a manual override
    const manual = createManualTvBroadcast(
      {
        raceId: race.id,
        countryCode: "DE",
        broadcaster: "Eurosport 1",
        accessType: "free",
        date: "2026-10-10",
        notes: "User verified linear TV broadcast",
      },
      db
    );
    expect(manual.isManual).toBe(true);

    // Automated sync runs twice for domestique
    upsertTvBroadcastsForSource(
      "domestique",
      [
        {
          raceId: race.id,
          countryCode: "DE",
          broadcaster: "Eurosport 1",
          accessType: "pay",
          date: "2026-10-10",
        },
        {
          raceId: race.id,
          countryCode: "DE",
          broadcaster: "discovery+",
          accessType: "stream",
          date: "2026-10-10",
        },
      ],
      { raceId: race.id },
      db
    );

    upsertTvBroadcastsForSource(
      "domestique",
      [
        {
          raceId: race.id,
          countryCode: "DE",
          broadcaster: "HBO Max",
          accessType: "stream",
          date: "2026-10-10",
        },
      ],
      { raceId: race.id },
      db
    );

    const rows = db
      .select()
      .from(tvBroadcasts)
      .where(eq(tvBroadcasts.raceId, race.id))
      .all();

    // Manual Eurosport 1 is untouched; old automated discovery+ was replaced by HBO Max
    expect(rows).toHaveLength(2);
    const manualRow = rows.find((r) => r.isManual === 1);
    const autoRow = rows.find((r) => r.isManual === 0);
    expect(manualRow?.broadcaster).toBe("Eurosport 1");
    expect(manualRow?.notes).toBe("User verified linear TV broadcast");
    expect(autoRow?.broadcaster).toBe("HBO Max");
  });
});

describe("Source HTML Parsers", () => {
  it("parses Domestique How-to-Watch table while ignoring sidebar table, duplicate tbody headers, and VPN noise", () => {
    const html = `
      <html><body>
        <h1 data-page-title>How to watch the 2026 Il Lombardia: Streaming and TV by Country</h1>
        <div data-col="main">
          <p>Elite Men's start: 10:40 CET. Fans in Australia can watch free to watch through SBS.</p>
          <p>UK fans need a subscription to the TNT Sports package (£30.99 a month).</p>
          <table class="w-full">
            <thead><tr><th>Location</th><th>Tour of Guanxi broadcasters</th></tr></thead>
            <tbody>
              <tr><td><p>Country/Region</p></td><td><p>Broadcaster</p></td></tr>
              <tr><td><p>United Kingdom</p></td><td><p>TNT Sports / HBO Max</p></td></tr>
              <tr><td><p>Australia</p></td><td><p>SBS</p></td></tr>
            </tbody>
          </table>
          <h2>How to watch while abroad?</h2>
          <p>Use ExpressVPN to stream while traveling.</p>
        </div>
        <aside>
          <table>
            <thead><tr><th>Gen</th><th>Name</th><th>Country</th><th>Team</th><th>UCI</th></tr></thead>
            <tbody><tr><td>M</td><td>Tadej Pogacar</td><td>SI</td><td>UAE</td><td>1</td></tr></tbody>
          </table>
        </aside>
      </body></html>
    `;

    const parsed = parseDomestiqueHowToWatchHtml(html);
    expect(parsed.startTimesCet).toHaveLength(1);
    expect(parsed.startTimesCet[0].timeHHMM).toBe("10:40");
    expect(parsed.rows).toHaveLength(2);
    expect(parsed.rows[0].regionRaw).toBe("United Kingdom");
    expect(parsed.rows[0].networks).toEqual(["TNT Sports", "HBO Max"]);
    expect(parsed.rows[1].regionRaw).toBe("Australia");
    expect(parsed.rows[1].accessHint).toBe("free");
  });

  it("parses Cyclocross24 UCI ranking despite malformed duplicate </td></td> tag", () => {
    const html = `
      <table class="table">
        <tbody>
          <tr class="r1_row r1_result">
            <td class="r1_uci_arrow">=</td>
            <td class="r1_uci_position">1</td>
            <td class="r1_uci_position">3</td>
            <td class="r1_uci_rider"><img class="flag" title="Belgium" /><a class="rurl" href="/rider/thibau-nys/">NYS Thibau</a></td>
            <td class="r1_uci_age">24</td>
            <td class="r1_uci_team"><a href="/teams/baloise/">Baloise Glowi Lions</a></td></td>
            <td class="r1_uci_points"><a href="/rider/thibau-nys/uciranking/">2077</a></td>
          </tr>
        </tbody>
      </table>
    `;
    const rows = parseCx24UciRankingHtml(html);
    expect(rows).toHaveLength(1);
    expect(rows[0].rank).toBe(1);
    expect(rows[0].prevRank).toBe(3);
    expect(rows[0].riderName).toBe("Thibau Nys");
    expect(rows[0].riderSlug).toBe("thibau-nys");
    expect(rows[0].nationality).toBe("BE");
    expect(rows[0].teamName).toBe("Baloise Glowi Lions");
    expect(rows[0].points).toBe(2077);
  });

  it("parses Cyclocross24 event hub schedule, TV info (skipping PDF), and ChronoRace live timing", () => {
    const html = `
      <table class="race_information">
        <tr class="ri_row"><th class="ri_info_left">Place:</th><td class="ri_info_right">Namur, Belgium</td></tr>
        <tr class="ri_row"><th class="ri_info_left">Date:</th><td class="ri_info_right">27 December 2026</td></tr>
      </table>
      <div class="raceinfo_block">
        <h2>Schedule</h2>
        <div class="ri_row_sch">
          <span class="ri_sch_date riLocalTime"><span class="racetime">15:10</span></span>
          <span class="ri_sch_category"><a href="/race/18703/">Men Elite</a></span>
          <span class="right_part"><a href="https://example.com/startlist.pdf">PDF</a></span>
        </div>
      </div>
      <div class="raceinfo_block">
        <h2>TV Info & Livestream</h2>
        <div class="tv-info-block">
          <ul>
            <li class="tv-info"><a href="https://www.youtube.com/@ucichannel/live"><img src="/files/tv/1.png" alt="Youtube" /><span class="lt_text">Youtube</span></a></li>
            <li class="tv-info"><a href="https://cyclocross24.com/files/pdf/tv.pdf"><img src="/images/icon/pdf-document.png" alt="Broadcast Info" /><span class="lt_text">Broadcast Info</span></a></li>
          </ul>
        </div>
      </div>
      <div class="raceinfo_block">
        <h2>Live Timing</h2>
        <div class="tv-info-block">
          <div class="lap-times">
            <a href="https://prod.chronorace.be/angular/results.html#/uci/event/20261227_cro/CRO/ME/xco/ME/ov"><span class="lt_text">Men Elite</span></a>
          </div>
        </div>
      </div>
    `;
    const parsed = parseCx24EventHubHtml(html);
    expect(parsed.place).toBe("Namur, Belgium");
    expect(parsed.schedule).toHaveLength(1);
    expect(parsed.schedule[0].timeHHMM).toBe("15:10");
    expect(parsed.schedule[0].categoryRaceId).toBe("18703");
    expect(parsed.schedule[0].startlistPdfUrl).toBe("https://example.com/startlist.pdf");
    expect(parsed.tvBroadcasters).toHaveLength(1);
    expect(parsed.tvBroadcasters[0].name).toBe("Youtube");
    expect(parsed.liveTimingLinks).toHaveLength(1);
    expect(parsed.liveTimingLinks[0].url).toContain("chronorace.be");
  });

  it("parses FirstCycling teams table data-* attributes and European dot points", () => {
    const html = `
      <table class="fc-tm-tabell" id="tmListe">
        <tbody>
          <tr data-sok="UAE Team Emirates-XRG UEX" data-nat="ae" data-navn="UAE Team Emirates-XRG" data-plass="1" data-seire="81">
            <td><a href="team.php?l=27852">UAE Team Emirates-XRG</a></td>
            <td class="fc-tm-rank"><small>30.979</small></td>
          </tr>
        </tbody>
      </table>
    `;
    const rows = parseFirstCyclingTeamsTableHtml(html);
    expect(rows).toHaveLength(1);
    expect(rows[0].name).toBe("UAE Team Emirates-XRG");
    expect(rows[0].code).toBe("UEX");
    expect(rows[0].countryCode).toBe("AE");
    expect(rows[0].uciRank).toBe(1);
    expect(rows[0].uciPoints).toBe(30979);
    expect(rows[0].seasonWins).toBe(81);
    expect(rows[0].fcTeamId).toBe("27852");
  });

  it("handles Radsport-News empty off-season TV page cleanly and parses populated German TV schedules", () => {
    expect(
      parseRadsportNewsTvHtml(
        '<div id="LayoutContentFrameContentMain"></div>'
      )
    ).toEqual([]);

    const inSeasonHtml = `
      <div id="LayoutContentFrameContentMain">
        <p>04.07.2026: 13:30 - 17:30 Uhr Eurosport 1 Tour de France</p>
      </div>
    `;
    const items = parseRadsportNewsTvHtml(inSeasonHtml);
    expect(items).toHaveLength(1);
    expect(items[0].dateIso).toBe("2026-07-04");
    expect(items[0].startTimeUtc).toBe("2026-07-04T11:30:00.000Z");
    expect(items[0].broadcaster).toBe("Eurosport 1");
    expect(items[0].raceName).toBe("Tour de France");
  });
});

describe("E2E QA Regression Guards (5 Data Quality Fixes)", () => {
  let db: AppDatabase;
  let close: () => void;

  beforeEach(() => {
    const conn = createDbForTesting(":memory:");
    db = conn.db;
    close = conn.close;
  });

  afterEach(() => {
    close();
  });

  it("Bug #1: rejects stage-schedule tables (numeric '10'..'21') in Domestique HTW and invalid country codes in normalizer", () => {
    expect(resolveCountryCode("10")).toBeNull();
    expect(resolveCountryCode("21")).toBeNull();
    expect(isValidCountryCode("10")).toBe(false);
    expect(isValidCountryCode("DE")).toBe(true);
    expect(isValidCountryCode("INT")).toBe(true);
    expect(parseRegionToCountryCodes("10")).toEqual([]);
    expect(parseRegionToCountryCodes("Stage 14")).toEqual([]);

    const htmlWithStageSchedule = `
      <html><body>
        <h1 data-page-title>How to watch the 2026 Tour de France</h1>
        <div data-col="main">
          <table class="w-full">
            <thead><tr><th>Stage</th><th>Date</th><th>Route</th></tr></thead>
            <tbody>
              <tr><td>10</td><td>14 Jul</td><td>Orleans - Saint-Amand (187 km)</td></tr>
              <tr><td>21</td><td>26 Jul</td><td>Monaco - Nice (33 km)</td></tr>
            </tbody>
          </table>
          <table class="w-full">
            <thead><tr><th>Country/Region</th><th>Broadcaster</th></tr></thead>
            <tbody>
              <tr><td>Germany</td><td>ARD / Eurosport 1</td></tr>
              <tr><td>14</td><td>Invalid Numeric Row</td></tr>
            </tbody>
          </table>
        </div>
      </body></html>
    `;

    const parsed = parseDomestiqueHowToWatchHtml(htmlWithStageSchedule);
    expect(parsed.rows).toHaveLength(1);
    expect(parsed.rows[0].regionRaw).toBe("Germany");
    expect(parsed.rows[0].networks).toEqual(["ARD", "Eurosport 1"]);

    // Direct upsert guard rejects numeric countryCode and garbage broadcaster
    const inserted = upsertTvBroadcastsForSource(
      "domestique",
      [
        { raceId: null, countryCode: "10", broadcaster: "14 Jul", date: "2026-07-14" },
        { raceId: null, countryCode: "21", broadcaster: "Monaco - Nice (187 km)", date: "2026-07-26" },
        { raceId: null, countryCode: "DE", broadcaster: "Eurosport 1", date: "2026-07-14" },
      ],
      { date: "2026-07-14" },
      db
    );
    expect(inserted).toBe(1);
    const saved = db.select().from(tvBroadcasts).all();
    expect(saved).toHaveLength(1);
    expect(saved[0].countryCode).toBe("DE");
  });

  it("Bug #2: preserves team classification names verbatim without reversing UAE/EF prefixes", () => {
    const uae = normalizeDomResultRow(
      { ranking: 1, title: "UAE Team Emirates-XRG", readableTime: "245:12:00" },
      true
    );
    const ef = normalizeDomResultRow(
      { ranking: 2, title: "EF Education-EasyPost", readableTime: "+ 12:34" },
      true
    );
    expect(uae?.riderName).toBe("UAE Team Emirates-XRG");
    expect(ef?.riderName).toBe("EF Education-EasyPost");
  });

  it("Bug #3: normalizes Cyclocross24 ditto time markers ('', '\"', '\"\"') to 's.t.'", () => {
    expect(normalizeCx24TimeText("''")).toBe("s.t.");
    expect(normalizeCx24TimeText('"')).toBe("s.t.");
    expect(normalizeCx24TimeText('""')).toBe("s.t.");
    expect(normalizeCx24TimeText("0:26")).toBe("0:26");
    expect(normalizeCx24TimeText("\u00a0")).toBeNull();
  });

  it("Bug #4: keeps Men WT and Women WWT teams separate and upgrades Road+CX teams to 'both'", () => {
    const menVisma = upsertTeamNormalized(
      {
        name: "Team Visma | Lease a Bike",
        code: "TVL",
        discipline: "road",
        gender: "men",
        category: "WT",
        countryCode: "NL",
        sourceKey: "firstcycling",
      },
      db
    );
    const womenVisma = upsertTeamNormalized(
      {
        name: "Team Visma | Lease a Bike",
        code: "TVW",
        discipline: "road",
        gender: "women",
        category: "WWT",
        countryCode: "NL",
        sourceKey: "firstcycling",
      },
      db
    );

    expect(menVisma.team.slug).toBe("team-visma-lease-a-bike");
    expect(womenVisma.team.slug).toBe("team-visma-lease-a-bike-women");
    expect(menVisma.team.id).not.toBe(womenVisma.team.id);

    const menReloaded = db
      .select()
      .from(teams)
      .where(eq(teams.id, menVisma.team.id))
      .get();
    expect(menReloaded?.category).toBe("WT");
    expect(menReloaded?.gender).toBe("men");

    // Existing Road WT team seen in CX context upgrades discipline to "both", never downgrades to "cyclocross"
    const decathlonRoad = upsertTeamNormalized(
      {
        name: "Decathlon CMA CGM",
        code: "DAT",
        discipline: "road",
        gender: "men",
        category: "WT",
        countryCode: "FR",
        sourceKey: "firstcycling",
      },
      db
    );
    const decathlonAfterCx = upsertTeamNormalized(
      {
        name: "Decathlon CMA CGM",
        discipline: "cyclocross",
        gender: "men",
        sourceKey: "cyclocross24",
      },
      db
    );
    expect(decathlonAfterCx.team.id).toBe(decathlonRoad.team.id);
    expect(decathlonAfterCx.team.discipline).toBe("both");
    expect(decathlonAfterCx.team.category).toBe("WT");
  });

  it("Bug #5 & Housekeeping: cleans invalid TV country codes, fixes ditto time marks, and normalizes historical live_events progressPct", () => {
    const { race } = upsertRaceNormalized(
      {
        name: "European Championships Road Race",
        season: 2026,
        discipline: "road",
        gender: "men",
        startDate: "2026-10-04",
        endDate: "2026-10-04",
        sourceKey: "domestique",
      },
      db
    );

    // Insert dirty legacy rows directly
    db.insert(tvBroadcasts)
      .values({
        raceId: race.id,
        countryCode: "14",
        broadcaster: "Stage 14",
        accessType: "pay",
        date: "2026-10-04",
        source: "domestique",
        isManual: 0,
      })
      .run();
    db.insert(tvBroadcasts)
      .values({
        raceId: race.id,
        countryCode: "DE",
        broadcaster: "ARD",
        accessType: "free",
        date: "2026-10-04",
        source: "manual",
        isManual: 1,
      })
      .run();

    db.insert(raceResults)
      .values({
        raceId: race.id,
        classification: "result",
        rank: 2,
        riderName: "Rider Two",
        timeText: "''",
        source: "cyclocross24",
      })
      .run();

    db.insert(liveEvents)
      .values({
        raceId: race.id,
        slug: "euro-rr-2026-10-04",
        raceName: "European Championships Road Race",
        discipline: "road",
        gender: "men",
        date: "2026-10-04",
        status: "live",
        progressPct: 93,
        kmRemaining: 13.7,
        podiumJson: JSON.stringify([{ rank: 1, riderName: "Winner" }]),
        source: "domestique",
      })
      .run();

    const stats = cleanupInvalidSyncedRows(db, "2026-12-27");
    expect(stats.invalidBroadcastsDeleted).toBe(1);
    expect(stats.dittoTimesFixed).toBe(1);
    expect(stats.historicalLiveEventsFixed).toBe(1);

    const remainingTv = db.select().from(tvBroadcasts).all();
    expect(remainingTv).toHaveLength(1);
    expect(remainingTv[0].countryCode).toBe("DE");
    expect(remainingTv[0].isManual).toBe(1);

    const fixedRes = db.select().from(raceResults).all();
    expect(fixedRes[0].timeText).toBe("s.t.");

    const fixedLive = db.select().from(liveEvents).all();
    expect(fixedLive[0].status).toBe("recent");
    expect(fixedLive[0].progressPct).toBe(100);
    expect(fixedLive[0].kmRemaining).toBe(0);
  });
});

