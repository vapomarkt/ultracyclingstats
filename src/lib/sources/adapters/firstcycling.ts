import * as cheerio from "cheerio";
import { and, eq, gte, lte } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import { races, uciRankings } from "@/db/schema";
import { addDaysIso, getTodayIso, toSlug } from "@/lib/format";
import type {
  AgeCategory,
  Gender,
  SourceAdapter,
  SourceSyncResult,
  SyncScope,
  TrackerLink,
} from "@/lib/types";
import { fetchText } from "../http";
import {
  computeRaceNameSimilarity,
  normalizeRiderName,
  parseEuropeanInt,
  resolveCountryCode,
  upsertLiveEventNormalized,
  upsertRaceHistoryEntry,
  upsertRaceNormalized,
  upsertRiderNormalized,
  upsertTeamNormalized,
} from "../normalizer";

const FC_BASE = "https://firstcycling.com";

// ---------------------------------------------------------------------------
// 1. Ongoing Races (/ongoing.php) — Verified Open HTTP 200
// ---------------------------------------------------------------------------

async function syncFirstCyclingOngoing(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const todayIso = getTodayIso();

  try {
    const { text: html } = await fetchText(`${FC_BASE}/ongoing.php`, {
      minDelayMs: 500,
    });
    const $ = cheerio.load(html);

    if ($(".no-data").length > 0 && $(".og-card").length === 0) {
      return { processed: 0, upserted: 0, errors: [] };
    }

    $(".og-section .og-card, .og-card").each((_idx, el) => {
      const $card = $(el);
      const rawGender = ($card.attr("data-gender") ?? "M").toUpperCase();
      const gender: Gender = rawGender === "F" || rawGender === "W" ? "women" : "men";
      const raceName =
        $card.find("h2, h3, .og-title, a").first().text().replace(/\s+/g, " ").trim();
      if (!raceName) return;
      processed++;

      const watchUtc =
        $card.find(".watch-time[data-utc]").first().attr("data-utc")?.trim() ||
        null;

      const candidates = database
        .select()
        .from(races)
        .where(
          and(
            eq(races.gender, gender),
            lte(races.startDate, addDaysIso(todayIso, 1)),
            gte(races.endDate, addDaysIso(todayIso, -1))
          )
        )
        .all();

      const matched =
        candidates.find(
          (c) => computeRaceNameSimilarity(raceName, c.name) >= 0.65
        ) ?? null;

      const trackerLinks: TrackerLink[] = [
        {
          label: "FirstCycling Ongoing",
          url: `${FC_BASE}/ongoing.php`,
          type: "firstcycling",
        },
      ];

      upsertLiveEventNormalized(
        {
          raceId: matched?.id ?? null,
          slug: matched?.slug ?? toSlug(`${raceName}-${gender}-${todayIso}`),
          raceName: matched?.name ?? raceName,
          discipline: (matched?.discipline as "road" | "cyclocross") ?? "road",
          gender,
          uciClass: matched?.uciClass ?? null,
          date: todayIso,
          startTimeUtc: watchUtc,
          status:
            watchUtc && Date.parse(watchUtc) <= Date.now()
              ? "live"
              : "upcoming_today",
          trackerLinks,
          source: "firstcycling",
        },
        database
      );
      upserted++;
    });
  } catch (error) {
    errors.push(
      `FirstCycling ongoing: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 2. Road Calendars (/races.php?y={YYYY}&t={CAT}) — Verified Open HTTP 200
// ---------------------------------------------------------------------------

interface FcCalendarTarget {
  year: number;
  t: number;
  gender: Gender;
  ageCategory: AgeCategory;
  label: string;
}

const FC_CALENDAR_TARGETS: readonly FcCalendarTarget[] = [
  // 2026 comprehensive Road tiers (Men & Women WT, Pro, .1, U23, Junior, Nationals)
  { year: 2026, t: 1, gender: "men", ageCategory: "elite", label: "2026 Men WT" },
  { year: 2026, t: 21, gender: "men", ageCategory: "elite", label: "2026 Men Pro" },
  { year: 2026, t: 22, gender: "men", ageCategory: "elite", label: "2026 Men .1" },
  { year: 2026, t: 3, gender: "men", ageCategory: "u23", label: "2026 Men U23" },
  { year: 2026, t: 4, gender: "men", ageCategory: "junior", label: "2026 Men Junior" },
  { year: 2026, t: 8, gender: "men", ageCategory: "elite", label: "2026 Men Nationals" },
  { year: 2026, t: 5, gender: "women", ageCategory: "elite", label: "2026 Women WWT" },
  { year: 2026, t: 31, gender: "women", ageCategory: "elite", label: "2026 Women Pro" },
  { year: 2026, t: 32, gender: "women", ageCategory: "elite", label: "2026 Women .1" },
  { year: 2026, t: 7, gender: "women", ageCategory: "junior", label: "2026 Women Junior" },
  { year: 2026, t: 9, gender: "women", ageCategory: "elite", label: "2026 Women Nationals" },
  // 2027 Road tiers (Men & Women WT, Pro, .1)
  { year: 2027, t: 1, gender: "men", ageCategory: "elite", label: "2027 Men WT" },
  { year: 2027, t: 21, gender: "men", ageCategory: "elite", label: "2027 Men Pro" },
  { year: 2027, t: 22, gender: "men", ageCategory: "elite", label: "2027 Men .1" },
  { year: 2027, t: 5, gender: "women", ageCategory: "elite", label: "2027 Women WWT" },
  { year: 2027, t: 31, gender: "women", ageCategory: "elite", label: "2027 Women Pro" },
  { year: 2027, t: 32, gender: "women", ageCategory: "elite", label: "2027 Women .1" },
];

function parseFcDateCell(
  raw: string,
  year: number
): { startDate: string; endDate: string } | null {
  const cleaned = raw.replace(/\s+/g, "").trim();
  const rangeMatch = /^(\d{2})\.(\d{2})-(\d{2})\.(\d{2})$/.exec(cleaned);
  if (rangeMatch) {
    const startDate = `${year}-${rangeMatch[2]}-${rangeMatch[1]}`;
    const endMonth = Number(rangeMatch[4]);
    const startMonth = Number(rangeMatch[2]);
    const endYear = endMonth < startMonth ? year + 1 : year;
    const endDate = `${endYear}-${rangeMatch[4]}-${rangeMatch[3]}`;
    return { startDate, endDate };
  }
  const singleMatch = /^(\d{2})\.(\d{2})$/.exec(cleaned);
  if (singleMatch) {
    const iso = `${year}-${singleMatch[2]}-${singleMatch[1]}`;
    return { startDate: iso, endDate: iso };
  }
  return null;
}

function extractFlagIso2(flagClassAttr: string | undefined): string | null {
  if (!flagClassAttr) return null;
  const m = /\bflag-([a-z]{2})\b/i.exec(flagClassAttr);
  return m ? resolveCountryCode(m[1]) : null;
}

async function syncFirstCyclingCalendars(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const target of FC_CALENDAR_TARGETS) {
    const url = `${FC_BASE}/races.php?y=${target.year}&t=${target.t}`;
    try {
      const { text: html } = await fetchText(url, { minDelayMs: 500 });
      const $ = cheerio.load(html);

      $("table.cal-list tbody tr.categoryTR").each((_idx, tr) => {
        const $tr = $(tr);
        const tds = $tr.find("td");
        if (tds.length < 4) return;

        const dateRange = parseFcDateCell(tds.eq(0).text(), target.year);
        if (!dateRange) return;

        const $raceCell = tds.eq(1);
        const $raceLink = $raceCell.find('a[href^="race.php?r="]').first();
        const raceName = $raceLink.text().replace(/\s+/g, " ").trim();
        if (!raceName) return;
        processed++;

        const href = $raceLink.attr("href") ?? "";
        const fcIdMatch = /[?&]r=(\d+)/.exec(href);
        const fcRaceId = fcIdMatch ? fcIdMatch[1] : undefined;
        const countryCode = extractFlagIso2(
          $raceCell.find("span.flag").first().attr("class")
        );
        const isStageRace =
          $tr.attr("data-type") === "stagerace" ||
          dateRange.endDate > dateRange.startDate;

        const $winnerCell = tds.eq(2);
        const $winnerLink = $winnerCell.find('a[href^="rider.php?r="]').first();
        const rawWinner =
          $winnerLink.attr("title")?.trim() ||
          $winnerLink.text().replace(/\s+/g, " ").trim();
        const winnerHref = $winnerLink.attr("href") ?? "";
        const winnerFcMatch = /[?&]r=(\d+)/.exec(winnerHref);
        const winnerFcId = winnerFcMatch ? winnerFcMatch[1] : undefined;

        let winnerName: string | null = null;
        let winnerSlug: string | null = null;
        if (rawWinner) {
          const norm = normalizeRiderName(rawWinner);
          winnerName = norm.fullName;
          winnerSlug = norm.slug;
          upsertRiderNormalized(
            {
              fullName: norm.fullName,
              firstName: norm.firstName,
              lastName: norm.lastName,
              slug: norm.slug,
              gender: target.gender,
              discipline: "road",
              sourceKey: "firstcycling",
              extraSourceUrls: winnerFcId
                ? { fcRiderId: winnerFcId }
                : undefined,
            },
            database
          );
        }

        const uciClass =
          tds.eq(3).find("span.cat").text().trim() ||
          tds.eq(3).text().trim() ||
          null;

        const { race } = upsertRaceNormalized(
          {
            name: raceName,
            season: target.year,
            discipline: "road",
            gender: target.gender,
            ageCategory: target.ageCategory,
            uciClass,
            countryCode,
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            isStageRace,
            winnerName,
            winnerSlug,
            sourceKey: "firstcycling",
            sourceUrl: fcRaceId
              ? `${FC_BASE}/race.php?r=${fcRaceId}&y=${target.year}`
              : url,
            extraSourceUrls: fcRaceId ? { fcRaceId } : undefined,
          },
          database
        );
        upserted++;

        if (winnerName && race.status === "finished") {
          upsertRaceHistoryEntry(
            {
              seriesSlug: race.seriesSlug,
              year: target.year,
              raceName: race.name,
              winnerName,
              winnerSlug,
              source: "firstcycling",
            },
            database
          );
        }
      });
    } catch (error) {
      errors.push(
        `FirstCycling calendar (${target.label}): ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 3. Teams (/teams.php?y=2026&d={1|2|3|7|10}&view=table) — Open HTTP 200
// ---------------------------------------------------------------------------

interface FcTeamDivisionTarget {
  d: number;
  gender: Gender;
  category: string;
}

const FC_TEAM_DIVISIONS: readonly FcTeamDivisionTarget[] = [
  { d: 1, gender: "men", category: "WT" },
  { d: 2, gender: "men", category: "ProTeam" },
  { d: 3, gender: "men", category: "Continental" },
  { d: 7, gender: "women", category: "WWT" },
  { d: 10, gender: "women", category: "Women ProTeam" },
];

export interface ParsedFcTeamRow {
  name: string;
  code: string | null;
  countryCode: string | null;
  uciRank: number | null;
  uciPoints: number | null;
  seasonWins: number | null;
  fcTeamId: string | null;
}

export function parseFirstCyclingTeamsTableHtml(html: string): ParsedFcTeamRow[] {
  const $ = cheerio.load(html);
  const out: ParsedFcTeamRow[] = [];

  $("table#tmListe tbody tr, table.fc-tm-tabell tbody tr").each((_idx, tr) => {
    const $tr = $(tr);
    const name =
      $tr.attr("data-navn")?.trim() ||
      $tr.find('a[href^="team.php?l="]').first().text().replace(/\s+/g, " ").trim();
    if (!name) return;

    const dataSok = $tr.attr("data-sok")?.trim() ?? "";
    const codeMatch = /\b([A-Z0-9]{3})$/.exec(dataSok);
    const code = codeMatch ? codeMatch[1] : null;
    const countryCode = resolveCountryCode($tr.attr("data-nat"));
    const uciRank = parseEuropeanInt($tr.attr("data-plass"));
    const seasonWins = parseEuropeanInt($tr.attr("data-seire"));
    const uciPoints = parseEuropeanInt($tr.find(".fc-tm-rank small").first().text());

    const teamHref = $tr.find('a[href^="team.php?l="]').first().attr("href") ?? "";
    const idMatch = /[?&]l=(\d+)/.exec(teamHref);
    const fcTeamId = idMatch ? idMatch[1] : null;

    out.push({
      name,
      code,
      countryCode,
      uciRank: uciRank && uciRank > 0 ? uciRank : null,
      uciPoints: uciPoints !== null && uciPoints >= 0 ? uciPoints : null,
      seasonWins: seasonWins !== null && seasonWins >= 0 ? seasonWins : null,
      fcTeamId,
    });
  });

  return out;
}

async function syncFirstCyclingTeams(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const year = 2026;

  for (const div of FC_TEAM_DIVISIONS) {
    const url = `${FC_BASE}/teams.php?y=${year}&d=${div.d}&view=table`;
    try {
      const { text: html } = await fetchText(url, { minDelayMs: 500 });
      const rows = parseFirstCyclingTeamsTableHtml(html);

      for (const row of rows) {
        processed++;
        upsertTeamNormalized(
          {
            name: row.name,
            code: row.code,
            discipline: "road",
            gender: div.gender,
            category: div.category,
            countryCode: row.countryCode,
            season: year,
            uciRank: row.uciRank,
            uciPoints: row.uciPoints,
            seasonWins: row.seasonWins,
            sourceKey: "firstcycling",
            sourceUrl: row.fcTeamId
              ? `${FC_BASE}/team.php?l=${row.fcTeamId}`
              : url,
            extraSourceUrls: row.fcTeamId
              ? { fcTeamId: row.fcTeamId }
              : undefined,
          },
          database
        );
        upserted++;
      }
    } catch (error) {
      errors.push(
        `FirstCycling teams (d=${div.d}): ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 4. Complementary CX UCI Ranking (/cyclocross.php?rank=UCI) — Open HTTP 200
// ---------------------------------------------------------------------------

async function syncFirstCyclingCxRankings(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const todayIso = getTodayIso();

  const targets: Array<{ url: string; gender: Gender }> = [
    { url: `${FC_BASE}/cyclocross.php?rank=UCI`, gender: "men" },
    { url: `${FC_BASE}/cyclocross.php?rank=UCI&g=1`, gender: "women" },
  ];

  for (const t of targets) {
    try {
      const { text: html } = await fetchText(t.url, { minDelayMs: 500 });
      const $ = cheerio.load(html);

      const existingUci = database
        .select({ id: uciRankings.id })
        .from(uciRankings)
        .where(
          and(
            eq(uciRankings.discipline, "cyclocross"),
            eq(uciRankings.gender, t.gender),
            eq(uciRankings.rankingType, "individual")
          )
        )
        .limit(1)
        .get();

      const parsedRows: Array<{
        rank: number;
        name: string;
        slug: string;
        nationality: string | null;
        points: number;
        fcRiderId: string | undefined;
      }> = [];

      $("table.rider-table tbody tr")
        .slice(0, 100)
        .each((_idx, tr) => {
          const tds = $(tr).find("td");
          if (tds.length < 4) return;

          const rank = parseEuropeanInt(tds.eq(0).text());
          if (!rank || rank <= 0) return;

          const $riderCell = tds.eq(1);
          const $link = $riderCell.find('a[href^="rider.php?r="]').first();
          const rawName =
            $link.attr("title")?.trim() ||
            $link.text().replace(/\s+/g, " ").trim();
          if (!rawName) return;

          const norm = normalizeRiderName(rawName);
          const href = $link.attr("href") ?? "";
          const idMatch = /[?&]r=(\d+)/.exec(href);
          const nationality =
            extractFlagIso2(
              $riderCell.find("span.flag").first().attr("class")
            ) ?? resolveCountryCode(tds.eq(2).text().trim());
          // Strip dot thousands separator ("2.077" -> 2077)
          const points = parseEuropeanInt(tds.eq(3).text()) ?? 0;

          parsedRows.push({
            rank,
            name: norm.fullName,
            slug: norm.slug,
            nationality,
            points,
            fcRiderId: idMatch ? idMatch[1] : undefined,
          });
        });

      for (const row of parsedRows) {
        processed++;
        upsertRiderNormalized(
          {
            fullName: row.name,
            slug: row.slug,
            nationality: row.nationality,
            gender: t.gender,
            discipline: "cyclocross",
            uciCxRank: row.rank,
            uciCxPoints: row.points,
            preserveExistingUciRank: Boolean(existingUci),
            sourceKey: "firstcycling",
            extraSourceUrls: row.fcRiderId
              ? { fcRiderId: row.fcRiderId }
              : undefined,
          },
          database
        );
        upserted++;
      }

      if (!existingUci && parsedRows.length > 0) {
        database.transaction((tx) => {
          for (const row of parsedRows) {
            tx.insert(uciRankings)
              .values({
                discipline: "cyclocross",
                gender: t.gender,
                rankingType: "individual",
                rank: row.rank,
                prevRank: null,
                entityName: row.name,
                entitySlug: row.slug,
                nationality: row.nationality,
                teamName: null,
                points: row.points,
                snapshotDate: todayIso,
                source: "firstcycling",
              })
              .run();
            upserted++;
          }
        });
      }
    } catch (error) {
      errors.push(
        `FirstCycling CX rankings (${t.gender}): ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// Exported FirstCycling Source Adapter
// ---------------------------------------------------------------------------

export const firstCyclingAdapter: SourceAdapter = {
  key: "firstcycling",
  name: "FirstCycling (Open Index)",
  description:
    "Complementary open Road calendars (2026–2027), WT/Pro/Conti team rosters, ongoing race cards, and CX ranking verification.",
  supportedScopes: ["full", "calendar", "teams", "rankings", "live"],

  async sync(
    scope: SyncScope,
    options?: Record<string, unknown>
  ): Promise<SourceSyncResult> {
    const database = (options?.database as AppDatabase | undefined) ?? getDb();
    let totalProcessed = 0;
    let totalUpserted = 0;
    const errors: string[] = [];
    const details: Record<string, unknown> = {};

    const shouldLive = scope === "full" || scope === "live";
    const shouldCal = scope === "full" || scope === "calendar";
    const shouldTeams = scope === "full" || scope === "teams";
    const shouldRankings = scope === "full" || scope === "rankings";

    if (shouldLive) {
      const og = await syncFirstCyclingOngoing(database);
      totalProcessed += og.processed;
      totalUpserted += og.upserted;
      errors.push(...og.errors);
      details.ongoing = {
        processed: og.processed,
        upserted: og.upserted,
        errors: og.errors.length,
      };
    }

    if (shouldCal) {
      const cal = await syncFirstCyclingCalendars(database);
      totalProcessed += cal.processed;
      totalUpserted += cal.upserted;
      errors.push(...cal.errors);
      details.calendar = {
        processed: cal.processed,
        upserted: cal.upserted,
        errors: cal.errors.length,
      };
    }

    if (shouldTeams) {
      const tm = await syncFirstCyclingTeams(database);
      totalProcessed += tm.processed;
      totalUpserted += tm.upserted;
      errors.push(...tm.errors);
      details.teams = {
        processed: tm.processed,
        upserted: tm.upserted,
        errors: tm.errors.length,
      };
    }

    if (shouldRankings) {
      const rk = await syncFirstCyclingCxRankings(database);
      totalProcessed += rk.processed;
      totalUpserted += rk.upserted;
      errors.push(...rk.errors);
      details.cxRankings = {
        processed: rk.processed,
        upserted: rk.upserted,
        errors: rk.errors.length,
      };
    }

    const status =
      errors.length === 0
        ? "success"
        : totalUpserted > 0
          ? "partial"
          : "error";

    return {
      sourceKey: "firstcycling",
      scope,
      status,
      recordsProcessed: totalProcessed,
      recordsUpserted: totalUpserted,
      errorMessage: errors.length > 0 ? errors.slice(0, 5).join("; ") : null,
      details,
    };
  },
};
