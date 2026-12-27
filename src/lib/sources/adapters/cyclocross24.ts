import * as cheerio from "cheerio";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  raceResults,
  races,
  riders,
  uciRankings,
  type RaceRow,
  type RiderRow,
} from "@/db/schema";
import {
  addDaysIso,
  getTodayIso,
  safeJsonParse,
  toSlug,
} from "@/lib/format";
import type {
  AgeCategory,
  Gender,
  LiveEventStatus,
  PalmaresItem,
  PodiumEntry,
  SourceAdapter,
  SourceSyncResult,
  SourceUrlsMap,
  SyncScope,
  TrackerLink,
} from "@/lib/types";
import { fetchText, HttpError, resolveUrl } from "../http";
import {
  localDateTimeToUtcIso,
  normalizeBroadcasterMeta,
  normalizeRiderName,
  parseEuropeanInt,
  parseHumanDateToIso,
  resolveCountryCode,
  upsertLiveEventNormalized,
  upsertRaceHistoryEntry,
  upsertRaceNormalized,
  upsertRiderNormalized,
  upsertTeamNormalized,
  upsertTvBroadcastsForSource,
  type NormalizedTvBroadcastEntry,
} from "../normalizer";

const CX24_BASE = "https://cyclocross24.com";
const CX24_DELAY_MS = 1000;

interface CxCategoryMeta {
  code: string;
  gender: Gender;
  ageCategory: AgeCategory;
}

const CX_CATEGORIES: readonly CxCategoryMeta[] = [
  { code: "ME", gender: "men", ageCategory: "elite" },
  { code: "WE", gender: "women", ageCategory: "elite" },
  { code: "MU", gender: "men", ageCategory: "u23" },
  { code: "WU", gender: "women", ageCategory: "u23" },
  { code: "MJ", gender: "men", ageCategory: "junior" },
  { code: "WJ", gender: "women", ageCategory: "junior" },
];

function parseCategoryLabel(label: string): {
  gender: Gender;
  ageCategory: AgeCategory;
} | null {
  const lower = label.toLowerCase();
  const isWomen =
    lower.includes("women") ||
    lower.includes("dames") ||
    lower.includes("female") ||
    /\b(we|wu|wj)\b/.test(lower);
  const isMen =
    lower.includes("men") ||
    lower.includes("heren") ||
    lower.includes("male") ||
    /\b(me|mu|mj)\b/.test(lower);

  if (!isWomen && !isMen) return null;
  const gender: Gender = isWomen ? "women" : "men";
  const ageCategory: AgeCategory =
    lower.includes("u23") || lower.includes("under 23") || /\b(mu|wu)\b/.test(lower)
      ? "u23"
      : lower.includes("junior") || /\b(mj|wj)\b/.test(lower)
        ? "junior"
        : "elite";
  return { gender, ageCategory };
}

export function normalizeCx24TimeText(
  raw: string | null | undefined
): string | null {
  if (!raw) return null;
  const cleaned = raw.replace(/\u00a0/g, " ").trim();
  if (!cleaned) return null;
  // Cyclocross24 renders ditto mark '' or " or "" for "same time"
  if (/^['"“”‘’´`]{1,2}$/.test(cleaned)) {
    return "s.t.";
  }
  return cleaned;
}

function parseTimeToGapSeconds(
  timeText: string | null,
  rank: number | null,
  prevGapSeconds: number | null = null
): number | null {
  if (rank === 1) return 0;
  if (!timeText) return null;
  if (timeText === "s.t.") return prevGapSeconds;
  const cleaned = timeText.replace(/^\+/, "").trim();
  const parts = cleaned.split(":").map((p) => Number.parseInt(p, 10));
  if (parts.some((n) => !Number.isFinite(n))) return null;
  if (parts.length === 2) return parts[0] * 60 + parts[1];
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2];
  return null;
}

// ---------------------------------------------------------------------------
// 1. Cyclocross Calendars (2025-2026 & 2026-2027 across ME/WE/MU/WU/MJ/WJ)
// ---------------------------------------------------------------------------

async function syncCx24Calendars(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  const seasons: Array<{ label: string; seasonNum: number }> = [
    { label: "2026-2027", seasonNum: 2027 },
    { label: "2025-2026", seasonNum: 2026 },
  ];

  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const s of seasons) {
    for (const cat of CX_CATEGORIES) {
      const url = `${CX24_BASE}/calendar/${s.label}/${cat.code}/`;
      try {
        const { text: html } = await fetchText(url, { minDelayMs: CX24_DELAY_MS });
        const $ = cheerio.load(html);

        $("li.cx-cal-row[data-race-class]").each((_idx, el) => {
          const $row = $(el);
          if ($row.hasClass("cx-cal-head")) return;

          const uciClass = $row.attr("data-race-class")?.trim() || null;
          const countryCode = resolveCountryCode(
            $row.attr("data-race-country") ??
              $row.find(".cx-cal-race img.flag").attr("alt")
          );
          const dateIso = $row.find("time[datetime]").first().attr("datetime")?.trim();
          if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso)) return;

          const $raceLink = $row.find(".cx-cal-race a.cx-cal-race-url").first();
          const raceName =
            $raceLink.find(".cx-cal-truncate").text().trim() ||
            $raceLink.text().replace(/\s+/g, " ").trim();
          if (!raceName) return;
          processed++;

          const rawHref = $raceLink.attr("href");
          const resolvedHref = resolveUrl(rawHref, CX24_BASE);
          const eventUrl =
            resolvedHref && !/\/race\/\d+\/?$/.test(resolvedHref)
              ? resolvedHref
              : null;

          const $winnerBox = $row.find(".cx-cal-winner").first();
          const cx24RaceId = $winnerBox.attr("data-race")?.trim() || undefined;
          const categoryRaceUrl = cx24RaceId
            ? `${CX24_BASE}/race/${cx24RaceId}/`
            : resolvedHref;

          const $winnerAnchor = $winnerBox.find("a.rurl").first();
          const rawWinnerName = $winnerAnchor.text().replace(/\s+/g, " ").trim();
          const winnerUrl = resolveUrl($winnerAnchor.attr("href"), CX24_BASE);
          const winnerCountry = resolveCountryCode(
            $winnerBox.find(".r1_land img.flag").attr("alt") ??
              $winnerBox.find("img.flag").attr("title")
          );

          let winnerName: string | null = null;
          let winnerSlug: string | null = null;

          if (rawWinnerName) {
            const norm = normalizeRiderName(rawWinnerName);
            winnerName = norm.fullName;
            winnerSlug = norm.slug;

            upsertRiderNormalized(
              {
                fullName: norm.fullName,
                firstName: norm.firstName,
                lastName: norm.lastName,
                slug: norm.slug,
                nationality: winnerCountry,
                gender: cat.gender,
                discipline: "cyclocross",
                sourceKey: "cyclocross24",
                sourceUrl: winnerUrl,
              },
              database
            );
          }

          const extraSourceUrls: SourceUrlsMap = {};
          if (eventUrl) extraSourceUrls.cyclocross24EventUrl = eventUrl;
          if (cx24RaceId) extraSourceUrls.cx24RaceId = cx24RaceId;

          const { race } = upsertRaceNormalized(
            {
              name: raceName,
              season: s.seasonNum,
              discipline: "cyclocross",
              gender: cat.gender,
              ageCategory: cat.ageCategory,
              uciClass,
              countryCode,
              startDate: dateIso,
              endDate: dateIso,
              isStageRace: false,
              stageCount: 1,
              profileType: "cx",
              winnerName,
              winnerSlug,
              winnerNationality: winnerCountry,
              sourceKey: "cyclocross24",
              sourceUrl: categoryRaceUrl,
              extraSourceUrls,
            },
            database
          );
          upserted++;

          if (winnerName && race.status === "finished") {
            upsertRaceHistoryEntry(
              {
                seriesSlug: race.seriesSlug,
                year: s.seasonNum,
                raceName: race.name,
                winnerName,
                winnerSlug,
                winnerNationality: winnerCountry,
                source: "cyclocross24",
              },
              database
            );
          }
        });
      } catch (error) {
        errors.push(
          `CX24 calendar ${s.label}/${cat.code}: ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 2. Cyclocross Teams (/teams/2027)
// ---------------------------------------------------------------------------

async function syncCx24Teams(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const endYear of [2027, 2026]) {
    try {
      const { text: html } = await fetchText(`${CX24_BASE}/teams/${endYear}`, {
        minDelayMs: CX24_DELAY_MS,
      });
      const $ = cheerio.load(html);
      let countThisYear = 0;

      $("li.r1_row").each((_idx, el) => {
        const $row = $(el);
        const $link = $row.find('.team_name a[href^="/teams/"]').first();
        const name = $link.text().replace(/\s+/g, " ").trim();
        if (!name) return;
        processed++;
        countThisYear++;

        const teamUrl = resolveUrl($link.attr("href"), CX24_BASE);
        const countryCode = resolveCountryCode(
          $row.find(".team_name img.flag").attr("title") ??
            $row.find(".team_name img.flag").attr("alt")
        );
        const code =
          $row.find(".team_short").first().text().trim().toUpperCase() || null;

        upsertTeamNormalized(
          {
            name,
            code,
            discipline: "cyclocross",
            gender: "men",
            category: "UCI Cyclocross Team",
            countryCode,
            season: endYear,
            sourceKey: "cyclocross24",
            sourceUrl: teamUrl,
          },
          database
        );
        upserted++;
      });

      if (countThisYear > 0) break; // Latest season has active CX teams
    } catch (error) {
      errors.push(
        `CX24 teams ${endYear}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 3. Cyclocross UCI Rankings (/uciranking/2026-2027/{ME|WE}/)
// ---------------------------------------------------------------------------

export interface ParsedCx24RankingRow {
  rank: number;
  prevRank: number | null;
  riderName: string;
  riderSlug: string;
  riderUrl: string | null;
  nationality: string | null;
  teamName: string | null;
  points: number;
}

/**
 * Pure parser for Cyclocross24 UCI ranking HTML (resilient against duplicate `</td></td>` bug).
 */
export function parseCx24UciRankingHtml(html: string): ParsedCx24RankingRow[] {
  const $ = cheerio.load(html);
  const out: ParsedCx24RankingRow[] = [];

  $("table.table tr.r1_row.r1_result").each((_idx, el) => {
    const $tr = $(el);
    const posCells = $tr.find("td.r1_uci_position");
    const rank = parseEuropeanInt(posCells.eq(0).text());
    if (!rank || rank <= 0) return;
    const prevRank = parseEuropeanInt(posCells.eq(1).text());

    const $riderCell = $tr.find("td.r1_uci_rider").first();
    const $riderLink = $riderCell.find("a.rurl").first();
    const rawName = $riderLink.text().replace(/\s+/g, " ").trim();
    if (!rawName) return;

    const norm = normalizeRiderName(rawName);
    const riderUrl = resolveUrl($riderLink.attr("href"), CX24_BASE);
    const nationality = resolveCountryCode(
      $riderCell.find("img.flag").attr("title") ??
        $riderCell.find("img.flag").attr("alt")
    );

    const teamName =
      $tr
        .find("td.r1_uci_team")
        .first()
        .text()
        .replace(/\u00a0/g, " ")
        .trim() || null;

    const pointsRaw =
      $tr.find("td.r1_uci_points a").first().text() ||
      $tr.find("td.r1_uci_points").first().text();
    const points = parseEuropeanInt(pointsRaw) ?? 0;

    out.push({
      rank,
      prevRank,
      riderName: norm.fullName,
      riderSlug: norm.slug,
      riderUrl,
      nationality,
      teamName,
      points,
    });
  });

  return out;
}

async function syncCx24Rankings(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const todayIso = getTodayIso();

  const targets: Array<{ cat: string; gender: Gender }> = [
    { cat: "ME", gender: "men" },
    { cat: "WE", gender: "women" },
  ];

  for (const t of targets) {
    try {
      const url = `${CX24_BASE}/uciranking/2026-2027/${t.cat}/`;
      const { text: html } = await fetchText(url, { minDelayMs: CX24_DELAY_MS });
      const rows = parseCx24UciRankingHtml(html);

      // Check if authoritative UCI DataRide already populated CX rankings
      const existingUci = database
        .select({ id: uciRankings.id })
        .from(uciRankings)
        .where(
          and(
            eq(uciRankings.discipline, "cyclocross"),
            eq(uciRankings.gender, t.gender),
            eq(uciRankings.rankingType, "individual"),
            eq(uciRankings.source, "uci")
          )
        )
        .limit(1)
        .get();

      for (const row of rows) {
        processed++;
        let teamId: number | null = null;
        if (row.teamName) {
          const tRes = upsertTeamNormalized(
            {
              name: row.teamName,
              discipline: "cyclocross",
              gender: t.gender,
              season: 2027,
              sourceKey: "cyclocross24",
            },
            database
          );
          teamId = tRes.team.id;
        }

        upsertRiderNormalized(
          {
            fullName: row.riderName,
            slug: row.riderSlug,
            nationality: row.nationality,
            gender: t.gender,
            teamId,
            teamName: row.teamName,
            discipline: "cyclocross",
            uciCxRank: row.rank,
            uciCxPoints: row.points,
            preserveExistingUciRank: Boolean(existingUci),
            sourceKey: "cyclocross24",
            sourceUrl: row.riderUrl,
          },
          database
        );
        upserted++;
      }

      if (!existingUci && rows.length > 0) {
        database.transaction((tx) => {
          tx.delete(uciRankings)
            .where(
              and(
                eq(uciRankings.discipline, "cyclocross"),
                eq(uciRankings.gender, t.gender),
                eq(uciRankings.rankingType, "individual"),
                eq(uciRankings.snapshotDate, todayIso)
              )
            )
            .run();

          for (const row of rows) {
            tx.insert(uciRankings)
              .values({
                discipline: "cyclocross",
                gender: t.gender,
                rankingType: "individual",
                rank: row.rank,
                prevRank: row.prevRank,
                entityName: row.riderName,
                entitySlug: row.riderSlug,
                nationality: row.nationality,
                teamName: row.teamName,
                points: row.points,
                snapshotDate: todayIso,
                source: "cyclocross24",
              })
              .run();
            upserted++;
          }
        });
      }
    } catch (error) {
      errors.push(
        `CX24 UCI ranking ${t.cat}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 4. Event Hub Parser (/race/{event-slug}/) — Schedule, TV, Live Timing, History
// ---------------------------------------------------------------------------

export interface ParsedCx24EventHub {
  place: string | null;
  officialWebsite: string | null;
  dateIso: string | null;
  schedule: Array<{
    timeHHMM: string;
    categoryLabel: string;
    categoryRaceId: string | null;
    categoryRaceUrl: string | null;
    startlistPdfUrl: string | null;
  }>;
  tvBroadcasters: Array<{
    name: string;
    streamUrl: string | null;
  }>;
  liveTimingLinks: Array<{
    label: string;
    url: string;
  }>;
  previousEdition: Array<{
    categoryLabel: string;
    podium: Array<{ rank: number; riderName: string; riderSlug: string }>;
  }>;
}

export function parseCx24EventHubHtml(html: string): ParsedCx24EventHub {
  const $ = cheerio.load(html);

  let place: string | null = null;
  let officialWebsite: string | null = null;
  let dateIso: string | null = null;

  $("table.race_information tr.ri_row").each((_idx, tr) => {
    const label = $(tr).find("th.ri_info_left").text().trim().toLowerCase();
    const $val = $(tr).find("td.ri_info_right");
    const valText = $val.text().replace(/\s+/g, " ").trim();
    if (label.startsWith("place")) {
      place = valText || null;
    } else if (label.startsWith("date")) {
      dateIso = parseHumanDateToIso(valText);
    } else if (label.startsWith("website")) {
      officialWebsite = resolveUrl($val.find("a").attr("href"), CX24_BASE);
    }
  });

  const schedule: ParsedCx24EventHub["schedule"] = [];
  const tvBroadcasters: ParsedCx24EventHub["tvBroadcasters"] = [];
  const liveTimingLinks: ParsedCx24EventHub["liveTimingLinks"] = [];
  const previousEdition: ParsedCx24EventHub["previousEdition"] = [];

  $("div.raceinfo_block").each((_bIdx, block) => {
    const $block = $(block);
    const heading = $block.find("h2").first().text().trim().toLowerCase();

    if (heading.includes("schedule")) {
      const dateHeaderText = $block.find(".ri_date").first().text().trim();
      const parsedHeaderDate = parseHumanDateToIso(dateHeaderText);
      if (parsedHeaderDate && !dateIso) {
        dateIso = parsedHeaderDate;
      }

      $block.find(".ri_row_sch").each((_rIdx, rowEl) => {
        const $row = $(rowEl);
        const timeHHMM =
          $row.find(".riLocalTime span.racetime").first().text().trim() ||
          $row.find("span.racetime").first().text().trim();
        const $catLink = $row.find(".ri_sch_category a").first();
        const categoryLabel =
          $catLink.text().trim() || $row.find(".ri_sch_category").text().trim();
        if (!categoryLabel) return;

        const catHref = $catLink.attr("href") || $row.find('.right_part a[href^="/race/"]').attr("href");
        const categoryRaceUrl = resolveUrl(catHref, CX24_BASE);
        const idMatch = /\/race\/(\d+)\/?$/.exec(categoryRaceUrl ?? "");
        const categoryRaceId = idMatch ? idMatch[1] : null;
        const startlistPdfUrl = resolveUrl(
          $row.find('.right_part a[href$=".pdf"]').first().attr("href"),
          CX24_BASE
        );

        schedule.push({
          timeHHMM,
          categoryLabel,
          categoryRaceId,
          categoryRaceUrl,
          startlistPdfUrl,
        });
      });
    } else if (heading.includes("tv") || heading.includes("livestream")) {
      $block.find("div.tv-info-block ul > li.tv-info > a").each((_i, aEl) => {
        const $a = $(aEl);
        const href = resolveUrl($a.attr("href"), CX24_BASE);
        const imgSrc = $a.find("img").attr("src") ?? "";
        if (
          imgSrc.includes("pdf-document") ||
          (href && href.toLowerCase().endsWith(".pdf"))
        ) {
          return;
        }
        const name =
          $a.find(".lt_text").text().trim() ||
          $a.find("img").attr("alt")?.trim() ||
          $a.text().trim();
        if (!name || /broadcast\s*info/i.test(name)) return;
        tvBroadcasters.push({ name, streamUrl: href });
      });
    } else if (heading.includes("live timing")) {
      $block.find("div.tv-info-block > div.lap-times > a, div.lap-times a").each((_i, aEl) => {
        const $a = $(aEl);
        const url = resolveUrl($a.attr("href"), CX24_BASE);
        const label = $a.find(".lt_text").text().trim() || $a.text().trim();
        if (url && label) {
          liveTimingLinks.push({ label, url });
        }
      });
    } else if (heading.includes("previous edition")) {
      $block.find(".ri_race_category, .col-md-6, .col-12").each((_cIdx, catEl) => {
        const $cat = $(catEl);
        const catHeading = $cat.find("h3.ri_fp_category").first().text().trim();
        if (!catHeading) return;
        const podium: Array<{ rank: number; riderName: string; riderSlug: string }> = [];
        $cat.find(".ri_row").each((_pIdx, pEl) => {
          const rank = parseEuropeanInt($(pEl).find(".ri_lw_left").text());
          const rawRider = $(pEl).find(".ri_lw_center a").text().trim();
          if (rank && rawRider) {
            const norm = normalizeRiderName(rawRider);
            podium.push({
              rank,
              riderName: norm.fullName,
              riderSlug: norm.slug,
            });
          }
        });
        if (podium.length > 0) {
          previousEdition.push({ categoryLabel: catHeading, podium });
        }
      });
    }
  });

  return {
    place,
    officialWebsite,
    dateIso,
    schedule,
    tvBroadcasters,
    liveTimingLinks,
    previousEdition,
  };
}

async function applyCx24EventHubToRaces(
  eventUrl: string,
  eventRaces: RaceRow[],
  database: AppDatabase
): Promise<{ broadcastsUpserted: number; liveUpserted: number }> {
  const { text: html } = await fetchText(eventUrl, { minDelayMs: CX24_DELAY_MS });
  const parsed = parseCx24EventHubHtml(html);
  const todayIso = getTodayIso();
  const now = new Date().toISOString();

  let broadcastsUpserted = 0;
  let liveUpserted = 0;

  // Map schedule & live timing to matching category races
  for (const race of eventRaces) {
    const urls = safeJsonParse<SourceUrlsMap>(race.sourceUrlsJson, {});
    const schItem = parsed.schedule.find((s) => {
      if (s.categoryRaceId && urls.cx24RaceId === s.categoryRaceId) return true;
      const cat = parseCategoryLabel(s.categoryLabel);
      return (
        cat !== null &&
        cat.gender === race.gender &&
        cat.ageCategory === race.ageCategory
      );
    });

    const timingItem = parsed.liveTimingLinks.find((lt) => {
      const cat = parseCategoryLabel(lt.label);
      return (
        cat !== null &&
        cat.gender === race.gender &&
        cat.ageCategory === race.ageCategory
      );
    });

    const startTimeUtc =
      schItem?.timeHHMM && /^\d{1,2}:\d{2}/.test(schItem.timeHHMM)
        ? localDateTimeToUtcIso(
            race.startDate,
            schItem.timeHHMM,
            "Europe/Brussels"
          )
        : race.startTimeUtc;

    database
      .update(races)
      .set({
        location: parsed.place || race.location,
        officialWebsite: parsed.officialWebsite || race.officialWebsite,
        startTimeUtc: startTimeUtc ?? race.startTimeUtc,
        liveTimingUrl: timingItem?.url || race.liveTimingUrl,
        startlistPdfUrl: schItem?.startlistPdfUrl || race.startlistPdfUrl,
        updatedAt: now,
      })
      .where(eq(races.id, race.id))
      .run();

    // Attach TV broadcasters to Elite races (and any race if only one category present)
    if (
      parsed.tvBroadcasters.length > 0 &&
      (race.ageCategory === "elite" || eventRaces.length === 1)
    ) {
      const tvEntries: NormalizedTvBroadcastEntry[] = [];
      for (const b of parsed.tvBroadcasters) {
        const meta = normalizeBroadcasterMeta(b.name, undefined, b.streamUrl);
        for (const cc of meta.defaultCountries) {
          tvEntries.push({
            raceId: race.id,
            countryCode: cc,
            broadcaster: meta.canonicalName,
            accessType: meta.accessType,
            startTimeUtc,
            date: race.startDate,
            streamUrl: b.streamUrl || meta.streamUrl,
            guideUrl: eventUrl,
          });
        }
      }

      broadcastsUpserted += upsertTvBroadcastsForSource(
        "cyclocross24",
        tvEntries,
        { raceId: race.id },
        database
      );
    }

    // Create/enrich live event ONLY for today or recent past (-3..0 days), never future races
    if (
      race.ageCategory === "elite" &&
      (race.startDate === todayIso ||
        (timingItem && race.startDate >= addDaysIso(todayIso, -3) && race.startDate <= todayIso))
    ) {
      const trackerLinks: TrackerLink[] = [];
      if (timingItem) {
        trackerLinks.push({
          label: `ChronoRace Live Timing (${timingItem.label})`,
          url: timingItem.url,
          type: "live_timing",
        });
      }
      trackerLinks.push({
        label: "Cyclocross24 Race Hub",
        url: eventUrl,
        type: "other",
      });
      if (parsed.officialWebsite) {
        trackerLinks.push({
          label: "Official Website",
          url: parsed.officialWebsite,
          type: "official",
        });
      }

      let status: LiveEventStatus = "recent";
      if (race.startDate === todayIso) {
        if (race.winnerName) {
          status = "finished_today";
        } else if (startTimeUtc && Date.parse(startTimeUtc) <= Date.now()) {
          status = "live";
        } else {
          status = "upcoming_today";
        }
      }

      const podium: PodiumEntry[] = race.winnerName
        ? [
            {
              rank: 1,
              riderName: race.winnerName,
              riderSlug: race.winnerSlug,
              riderNationality: race.winnerNationality,
              teamName: race.winnerTeam,
            },
          ]
        : [];

      upsertLiveEventNormalized(
        {
          raceId: race.id,
          slug: race.slug,
          raceName: race.name,
          stageName:
            race.gender === "women" ? "Women Elite" : "Men Elite",
          discipline: "cyclocross",
          gender: race.gender as Gender,
          uciClass: race.uciClass,
          date: race.startDate,
          startTimeUtc,
          status,
          routeSummary: parsed.place,
          trackerLinks,
          podium,
          source: "cyclocross24",
        },
        database
      );
      liveUpserted++;
    }

    // Previous edition history
    const prevBlock = parsed.previousEdition.find((p) => {
      const cat = parseCategoryLabel(p.categoryLabel);
      return (
        cat !== null &&
        cat.gender === race.gender &&
        cat.ageCategory === race.ageCategory
      );
    });
    if (prevBlock && prevBlock.podium[0]) {
      upsertRaceHistoryEntry(
        {
          seriesSlug: race.seriesSlug,
          year: race.season - 1,
          raceName: race.name,
          winnerName: prevBlock.podium[0].riderName,
          winnerSlug: prevBlock.podium[0].riderSlug,
          secondName: prevBlock.podium[1]?.riderName ?? null,
          thirdName: prevBlock.podium[2]?.riderName ?? null,
          source: "cyclocross24",
        },
        database
      );
    }
  }

  return { broadcastsUpserted, liveUpserted };
}

async function syncCx24FeaturedEventHubs(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  const todayIso = getTodayIso();
  const windowFrom = addDaysIso(todayIso, -14);
  const windowTo = addDaysIso(todayIso, 14);

  const nearbyRaces = database
    .select()
    .from(races)
    .where(
      and(
        eq(races.discipline, "cyclocross"),
        gte(races.startDate, windowFrom),
        lte(races.startDate, windowTo)
      )
    )
    .all();

  // Group races by cyclocross24EventUrl
  const byEventUrl = new Map<string, RaceRow[]>();
  for (const r of nearbyRaces) {
    const urls = safeJsonParse<SourceUrlsMap>(r.sourceUrlsJson, {});
    const eventUrl = urls.cyclocross24EventUrl;
    if (!eventUrl) continue;
    const list = byEventUrl.get(eventUrl) ?? [];
    list.push(r);
    byEventUrl.set(eventUrl, list);
  }

  // Prioritize closest events to today (up to 15 hubs per sync)
  const sortedHubs = Array.from(byEventUrl.entries())
    .sort(([, aRaces], [, bRaces]) => {
      const aDist = Math.abs(
        Date.parse(`${aRaces[0].startDate}T00:00:00Z`) -
          Date.parse(`${todayIso}T00:00:00Z`)
      );
      const bDist = Math.abs(
        Date.parse(`${bRaces[0].startDate}T00:00:00Z`) -
          Date.parse(`${todayIso}T00:00:00Z`)
      );
      return aDist - bDist;
    })
    .slice(0, 12);

  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const [eventUrl, eventRaces] of sortedHubs) {
    processed++;
    try {
      const res = await applyCx24EventHubToRaces(eventUrl, eventRaces, database);
      upserted += res.broadcastsUpserted + res.liveUpserted;
    } catch (error) {
      errors.push(
        `CX24 hub (${eventUrl}): ${error instanceof Error ? error.message : String(error)}`
      );
      if (error instanceof HttpError && error.status === 429) {
        break;
      }
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 5. Full Category Results Table (/race/{numericId}/)
// ---------------------------------------------------------------------------

export async function fetchAndStoreCx24CategoryResults(
  raceRow: RaceRow,
  database: AppDatabase = getDb()
): Promise<number> {
  const urls = safeJsonParse<SourceUrlsMap>(raceRow.sourceUrlsJson, {});
  const raceUrl =
    urls.cx24RaceId
      ? `${CX24_BASE}/race/${urls.cx24RaceId}/`
      : urls.cyclocross24 && /\/race\/\d+\/?$/.test(urls.cyclocross24)
        ? urls.cyclocross24
        : null;

  if (!raceUrl) return 0;

  const { text: html } = await fetchText(raceUrl, { minDelayMs: CX24_DELAY_MS });
  const $ = cheerio.load(html);

  const parsedRows: Array<{
    rank: number | null;
    rankLabel: string;
    riderName: string;
    riderSlug: string;
    riderUrl: string | null;
    nationality: string | null;
    age: number | null;
    teamName: string | null;
    timeText: string | null;
    gapSeconds: number | null;
    cx24RiderId: string | undefined;
  }> = [];

  let lastGapSeconds: number | null = 0;

  $("table#tablesorter-results tr.r1_row.r1_result[data-rider]").each(
    (_idx, el) => {
      const $tr = $(el);
      const cx24RiderId = $tr.attr("data-rider")?.trim() || undefined;
      const posRaw = $tr.find("td.res_position").text().trim();
      const rank = /^\d+$/.test(posRaw) ? Number.parseInt(posRaw, 10) : null;
      const rankLabel = posRaw || (rank !== null ? String(rank) : "");

      const $riderCell = $tr.find("td.res_rider");
      const $riderLink = $riderCell.find("a.rurl").first();
      const rawName = $riderLink.text().replace(/\s+/g, " ").trim();
      if (!rawName) return;

      const norm = normalizeRiderName(rawName);
      const riderUrl = resolveUrl($riderLink.attr("href"), CX24_BASE);
      const nationality = resolveCountryCode(
        $riderCell.find("img.flag").attr("title") ??
          $riderCell.find("img.flag").attr("alt")
      );
      const age = parseEuropeanInt($tr.find("td.res_age").text());
      const teamName =
        $tr
          .find("td.res_team")
          .text()
          .replace(/\u00a0/g, " ")
          .trim() || null;
      const timeText = normalizeCx24TimeText($tr.find("td.res_time").text());
      const gapSeconds = parseTimeToGapSeconds(timeText, rank, lastGapSeconds);
      if (gapSeconds !== null) {
        lastGapSeconds = gapSeconds;
      }

      parsedRows.push({
        rank,
        rankLabel,
        riderName: norm.fullName,
        riderSlug: norm.slug,
        riderUrl,
        nationality,
        age,
        teamName,
        timeText,
        gapSeconds,
        cx24RiderId,
      });
    }
  );

  if (parsedRows.length === 0) return 0;

  const gender = (raceRow.gender as Gender) || "men";

  database.transaction((tx) => {
    tx.delete(raceResults).where(eq(raceResults.raceId, raceRow.id)).run();

    for (const row of parsedRows) {
      const rRes = upsertRiderNormalized(
        {
          fullName: row.riderName,
          slug: row.riderSlug,
          nationality: row.nationality,
          gender,
          teamName: row.teamName,
          discipline: "cyclocross",
          sourceKey: "cyclocross24",
          sourceUrl: row.riderUrl,
          extraSourceUrls: row.cx24RiderId
            ? { cx24RiderId: row.cx24RiderId }
            : undefined,
        },
        database
      );

      tx.insert(raceResults)
        .values({
          raceId: raceRow.id,
          stageId: null,
          classification: "result",
          rank: row.rank,
          rankLabel: row.rankLabel,
          riderId: rRes?.rider.id ?? null,
          riderName: row.riderName,
          riderSlug: row.riderSlug,
          riderNationality: row.nationality,
          teamName: row.teamName,
          teamSlug: row.teamName ? toSlug(row.teamName) : null,
          timeText: row.timeText,
          gapSeconds: row.gapSeconds,
          age: row.age,
          source: "cyclocross24",
        })
        .run();
    }

    const winner = parsedRows.find((r) => r.rank === 1);
    if (winner) {
      tx.update(races)
        .set({
          status: "finished",
          winnerName: winner.riderName,
          winnerSlug: winner.riderSlug,
          winnerNationality: winner.nationality || raceRow.winnerNationality,
          winnerTeam: winner.teamName || raceRow.winnerTeam,
          updatedAt: new Date().toISOString(),
        })
        .where(eq(races.id, raceRow.id))
        .run();

      const second = parsedRows.find((r) => r.rank === 2);
      const third = parsedRows.find((r) => r.rank === 3);
      upsertRaceHistoryEntry(
        {
          seriesSlug: raceRow.seriesSlug,
          year: raceRow.season,
          raceName: raceRow.name,
          winnerName: winner.riderName,
          winnerSlug: winner.riderSlug,
          winnerNationality: winner.nationality,
          winnerTeam: winner.teamName,
          secondName: second?.riderName ?? null,
          thirdName: third?.riderName ?? null,
          source: "cyclocross24",
        },
        database
      );
    }
  });

  return parsedRows.length;
}

async function syncCx24RecentResults(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  const todayIso = getTodayIso();
  const recentFinished = database
    .select()
    .from(races)
    .where(
      and(
        eq(races.discipline, "cyclocross"),
        eq(races.ageCategory, "elite"),
        lte(races.startDate, todayIso)
      )
    )
    .orderBy(desc(races.startDate))
    .limit(30)
    .all();

  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const race of recentFinished) {
    if (processed >= 10) break;

    const existingCount = database
      .select({ id: raceResults.id })
      .from(raceResults)
      .where(eq(raceResults.raceId, race.id))
      .all().length;

    // Fetch if missing full results or race occurred today/yesterday
    if (existingCount >= 10 && race.startDate < addDaysIso(todayIso, -1)) {
      continue;
    }

    const urls = safeJsonParse<SourceUrlsMap>(race.sourceUrlsJson, {});
    if (!urls.cx24RaceId && !(urls.cyclocross24 && /\/race\/\d+\/?$/.test(urls.cyclocross24))) {
      continue;
    }

    processed++;
    try {
      const count = await fetchAndStoreCx24CategoryResults(race, database);
      upserted += count;
    } catch (error) {
      errors.push(
        `CX24 results (${race.slug}): ${error instanceof Error ? error.message : String(error)}`
      );
      if (error instanceof HttpError && error.status === 429) {
        break;
      }
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 6. On-Demand Deep Hydrators (CX Race & CX Rider)
// ---------------------------------------------------------------------------

export async function hydrateCyclocross24Race(
  raceRow: RaceRow,
  database: AppDatabase = getDb()
): Promise<{
  hydrated: boolean;
  resultsCount: number;
  broadcastsCount: number;
  error?: string;
}> {
  const urls = safeJsonParse<SourceUrlsMap>(raceRow.sourceUrlsJson, {});
  let resultsCount = 0;
  let broadcastsCount = 0;
  const errs: string[] = [];

  if (urls.cyclocross24EventUrl) {
    try {
      const siblingRaces = database
        .select()
        .from(races)
        .where(
          and(
            eq(races.discipline, "cyclocross"),
            eq(races.startDate, raceRow.startDate)
          )
        )
        .all()
        .filter((r) => {
          const rUrls = safeJsonParse<SourceUrlsMap>(r.sourceUrlsJson, {});
          return (
            r.id === raceRow.id ||
            rUrls.cyclocross24EventUrl === urls.cyclocross24EventUrl
          );
        });

      const res = await applyCx24EventHubToRaces(
        urls.cyclocross24EventUrl,
        siblingRaces.length > 0 ? siblingRaces : [raceRow],
        database
      );
      broadcastsCount = res.broadcastsUpserted;
    } catch (error) {
      errs.push(error instanceof Error ? error.message : String(error));
    }
  }

  try {
    resultsCount = await fetchAndStoreCx24CategoryResults(raceRow, database);
  } catch (error) {
    errs.push(error instanceof Error ? error.message : String(error));
  }

  const now = new Date().toISOString();
  database
    .update(races)
    .set({ detailsHydratedAt: now, updatedAt: now })
    .where(eq(races.id, raceRow.id))
    .run();

  return {
    hydrated: resultsCount > 0 || broadcastsCount > 0 || errs.length === 0,
    resultsCount,
    broadcastsCount,
    ...(errs.length > 0 ? { error: errs.join("; ") } : {}),
  };
}

export async function hydrateCyclocross24Rider(
  riderRow: RiderRow,
  database: AppDatabase = getDb()
): Promise<{ hydrated: boolean; resultsLinked: number; error?: string }> {
  const urls = safeJsonParse<SourceUrlsMap>(riderRow.sourceUrlsJson, {});
  const targetUrl =
    urls.cyclocross24 || `${CX24_BASE}/rider/${riderRow.slug}/`;

  try {
    const { text: html, finalUrl } = await fetchText(targetUrl, {
      minDelayMs: 450,
    });
    const $ = cheerio.load(html);

    let firstName = riderRow.firstName;
    let lastName = riderRow.lastName;
    let birthDate = riderRow.birthDate;
    let birthPlace = riderRow.birthPlace;
    let nationality = riderRow.nationality;
    let teamName = riderRow.teamName;
    let heightCm = riderRow.heightCm;
    let weightKg = riderRow.weightKg;
    let uciCxRank = riderRow.uciCxRank;

    $("table.riderinfo-table tr").each((_idx, tr) => {
      const label = $(tr).find("th").text().trim().toLowerCase();
      const val = $(tr).find("td").text().replace(/\s+/g, " ").trim();
      if (!val) return;

      if (label === "name" || label === "first name") firstName = val;
      else if (label === "surname" || label === "last name") lastName = val;
      else if (label.includes("date of birth")) {
        birthDate = parseHumanDateToIso(val) ?? birthDate;
      } else if (label.includes("place of birth")) birthPlace = val;
      else if (label.includes("nationality")) {
        nationality = resolveCountryCode(val) ?? nationality;
      } else if (label === "team") teamName = val;
      else if (label.includes("height")) {
        const m = /(\d{2,3})/.exec(val);
        if (m) heightCm = Number(m[1]);
      } else if (label.includes("weight")) {
        const m = /(\d{2,3}(?:[.,]\d+)?)/.exec(val);
        if (m) weightKg = Number(m[1].replace(",", "."));
      } else if (label.includes("uci ranking")) {
        const m = /(\d+)/.exec(val);
        if (m) uciCxRank = Number(m[1]);
      }
    });

    // Trophy cabinet / palmarès
    const existingPalmares = safeJsonParse<PalmaresItem[]>(
      riderRow.palmaresJson,
      []
    );
    const cxPalmares: PalmaresItem[] = [];
    $(".trophy-cabinet li.medal-box a[title]").each((_idx, aEl) => {
      const title = $(aEl).attr("title")?.trim();
      if (!title) return;
      const yearMatch = /\b(19|20)\d{2}\b/.exec(title);
      cxPalmares.push({
        year: yearMatch ? Number(yearMatch[0]) : null,
        raceName: title,
        discipline: "cyclocross",
      });
    });

    const mergedPalmares = [
      ...existingPalmares,
      ...cxPalmares.filter(
        (cp) => !existingPalmares.some((ep) => ep.raceName === cp.raceName)
      ),
    ];

    const mergedUrls: SourceUrlsMap = {
      ...urls,
      cyclocross24: finalUrl,
    };

    const existingDisciplines = new Set(
      (riderRow.disciplines || "cyclocross")
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    );
    existingDisciplines.add("cyclocross");

    const now = new Date().toISOString();
    database
      .update(riders)
      .set({
        firstName,
        lastName,
        birthDate,
        birthPlace,
        nationality,
        teamName,
        heightCm,
        weightKg,
        uciCxRank,
        disciplines: Array.from(existingDisciplines).sort().join(","),
        palmaresJson:
          mergedPalmares.length > 0
            ? JSON.stringify(mergedPalmares.slice(0, 40))
            : riderRow.palmaresJson,
        sourceUrlsJson: JSON.stringify(mergedUrls),
        detailsHydratedAt: now,
        updatedAt: now,
      })
      .where(eq(riders.id, riderRow.id))
      .run();

    // Link seasonal CX results (first 2 season tables)
    let resultsLinked = 0;
    $("table.rider_table")
      .slice(0, 2)
      .each((_tIdx, tableEl) => {
        $(tableEl)
          .find("tr.rider_result_row")
          .each((_rIdx, tr) => {
            const $tr = $(tr);
            const dateIso = parseHumanDateToIso(
              $tr.find("td.rider_result_date").text().trim()
            );
            const $raceLink = $tr.find("td.rider_result_race a.race-name").first();
            const raceName = $raceLink.text().trim();
            if (!dateIso || !raceName) return;

            const raceUrl = resolveUrl($raceLink.attr("href"), CX24_BASE);
            const countryCode = resolveCountryCode(
              $tr.find("td.rider_result_race img.flag").attr("title")
            );
            const catText = $tr.find("td.rider_result_cat").text().trim();
            const uciClass = $tr.find("td.rider_result_class").text().trim() || null;
            const posText = $tr.find("td.rider_result_position").text().trim();
            const rank = /^\d+$/.test(posText) ? Number(posText) : null;

            const ageCategory: AgeCategory = /u23/i.test(catText)
              ? "u23"
              : /jun/i.test(catText)
                ? "junior"
                : "elite";
            const month = Number(dateIso.slice(5, 7));
            const year = Number(dateIso.slice(0, 4));
            const season = month >= 8 ? year + 1 : year;
            const idMatch = /\/race\/(\d+)\/?$/.exec(raceUrl ?? "");

            const { race } = upsertRaceNormalized(
              {
                name: raceName,
                season,
                discipline: "cyclocross",
                gender: (riderRow.gender as Gender) || "men",
                ageCategory,
                uciClass,
                countryCode,
                startDate: dateIso,
                endDate: dateIso,
                sourceKey: "cyclocross24",
                sourceUrl: raceUrl,
                extraSourceUrls: idMatch ? { cx24RaceId: idMatch[1] } : undefined,
              },
              database
            );

            const exists = database
              .select({ id: raceResults.id })
              .from(raceResults)
              .where(
                and(
                  eq(raceResults.raceId, race.id),
                  eq(raceResults.riderSlug, riderRow.slug)
                )
              )
              .limit(1)
              .get();

            if (!exists) {
              database
                .insert(raceResults)
                .values({
                  raceId: race.id,
                  stageId: null,
                  classification: "result",
                  rank,
                  rankLabel: posText || null,
                  riderId: riderRow.id,
                  riderName: riderRow.fullName,
                  riderSlug: riderRow.slug,
                  riderNationality: nationality,
                  teamName,
                  teamSlug: teamName ? toSlug(teamName) : null,
                  source: "cyclocross24",
                })
                .run();
              resultsLinked++;
            }
          });
      });

    return { hydrated: true, resultsLinked };
  } catch (error) {
    return {
      hydrated: false,
      resultsLinked: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// ---------------------------------------------------------------------------
// Exported Cyclocross24 Source Adapter
// ---------------------------------------------------------------------------

export const cyclocross24Adapter: SourceAdapter = {
  key: "cyclocross24",
  name: "Cyclocross24",
  description:
    "Cyclo-cross calendars across all categories (ME/WE/MU/WU/MJ/WJ), teams, rankings, TV guides, ChronoRace live timing, and full race results.",
  supportedScopes: [
    "full",
    "calendar",
    "results",
    "rankings",
    "tv",
    "live",
    "teams",
    "race_detail",
    "rider_detail",
  ],

  async sync(
    scope: SyncScope,
    options?: Record<string, unknown>
  ): Promise<SourceSyncResult> {
    const database = (options?.database as AppDatabase | undefined) ?? getDb();
    let totalProcessed = 0;
    let totalUpserted = 0;
    const errors: string[] = [];
    const details: Record<string, unknown> = {};

    const shouldCal = scope === "full" || scope === "calendar";
    const shouldTeams = scope === "full" || scope === "teams";
    const shouldRankings = scope === "full" || scope === "rankings";
    const shouldHubs =
      scope === "full" ||
      scope === "tv" ||
      scope === "live" ||
      scope === "results";
    const shouldResults = scope === "full" || scope === "results";

    if (shouldCal) {
      const cal = await syncCx24Calendars(database);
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
      const tm = await syncCx24Teams(database);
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
      const rk = await syncCx24Rankings(database);
      totalProcessed += rk.processed;
      totalUpserted += rk.upserted;
      errors.push(...rk.errors);
      details.rankings = {
        processed: rk.processed,
        upserted: rk.upserted,
        errors: rk.errors.length,
      };
    }

    if (shouldHubs) {
      const hubs = await syncCx24FeaturedEventHubs(database);
      totalProcessed += hubs.processed;
      totalUpserted += hubs.upserted;
      errors.push(...hubs.errors);
      details.eventHubs = {
        processed: hubs.processed,
        upserted: hubs.upserted,
        errors: hubs.errors.length,
      };
    }

    if (shouldResults) {
      const res = await syncCx24RecentResults(database);
      totalProcessed += res.processed;
      totalUpserted += res.upserted;
      errors.push(...res.errors);
      details.results = {
        processed: res.processed,
        upserted: res.upserted,
        errors: res.errors.length,
      };
    }

    const status =
      errors.length === 0
        ? "success"
        : totalUpserted > 0
          ? "partial"
          : "error";

    return {
      sourceKey: "cyclocross24",
      scope,
      status,
      recordsProcessed: totalProcessed,
      recordsUpserted: totalUpserted,
      errorMessage: errors.length > 0 ? errors.slice(0, 5).join("; ") : null,
      details,
    };
  },
};
