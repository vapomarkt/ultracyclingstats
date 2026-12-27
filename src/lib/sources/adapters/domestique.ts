import * as cheerio from "cheerio";
import { and, desc, eq, gte, lte } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  raceResults,
  races,
  riders,
  stages,
  startlistEntries,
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
  ClassificationType,
  Gender,
  LiveEventStatus,
  LiveUpdateItem,
  PalmaresItem,
  PodiumEntry,
  RaceStatus,
  SourceAdapter,
  SourceSyncResult,
  SourceUrlsMap,
  SyncScope,
  TrackerLink,
  TvAccessType,
  UpcomingProgramItem,
} from "@/lib/types";
import {
  extractJsVarJson,
  fetchJson,
  fetchText,
  resolveUrl,
} from "../http";
import {
  computeRaceNameSimilarity,
  generateDefaultProfilePoints,
  isNationalTeamName,
  localDateTimeToUtcIso,
  normalizeBroadcasterMeta,
  normalizeProfileType,
  normalizeRiderName,
  parseRegionToCountryCodes,
  resolveCountryCode,
  upsertLiveEventNormalized,
  upsertRaceHistoryEntry,
  upsertRaceNormalized,
  upsertRiderNormalized,
  upsertTeamNormalized,
  upsertTvBroadcastsForSource,
  type NormalizedTvBroadcastEntry,
} from "../normalizer";

const DOMESTIQUE_BASE = "https://www.domestiquecycling.com";

// ---------------------------------------------------------------------------
// Domestique Embedded JSON Interfaces
// ---------------------------------------------------------------------------

interface DomCountry {
  short?: string;
  full?: string;
}

interface DomGender {
  short?: string;
  medium?: string;
  full?: string;
}

interface DomTeamRef {
  id?: number;
  title?: string;
  name?: string;
  url?: string;
  uciCode?: string;
  iso?: string;
  country?: DomCountry;
  division?: { short?: string; full?: string } | null;
}

interface DomLeaderRef {
  id?: number;
  riderId?: number;
  firstName?: string;
  lastName?: string;
  title?: string;
  iso?: string;
  birthDate?: string;
  url?: string;
  country?: DomCountry;
  team?: DomTeamRef;
  ranking?: {
    position?: number;
    time?: number;
    uciRanking?: number;
  };
}

interface DomCalendarEntry {
  id?: number;
  title?: string;
  url?: string;
  cyclingExternalId?: string | number | null;
  dateStart?: string;
  dateEnd?: string;
  date?: string[];
  categoryCode?: string;
  country?: DomCountry;
  gender?: DomGender;
  state?: string;
  category?: string;
  leader?: DomLeaderRef | null;
}

interface DomContentItem {
  id?: number;
  title?: string;
  section?: string;
  url?: string;
  postDate?: string;
}

interface DomContentOverview {
  content?: DomContentItem[];
}

interface DomRankingRow {
  id?: number;
  riderId?: number;
  cyclingExternalId?: string | number;
  title?: string;
  name?: string;
  firstName?: string;
  lastName?: string;
  url?: string;
  country?: DomCountry;
  startNumber?: number | string;
  stillInTheRace?: boolean;
  team?: DomTeamRef;
  ranking?: number | string;
  position?: number | string;
  time?: number | string;
  readableTime?: string;
  points?: number | string;
  uciCode?: string;
}

interface DomStartlistTeam {
  id?: number;
  name?: string;
  title?: string;
  country?: DomCountry;
  riders?: DomRankingRow[];
}

interface DomStage {
  id?: number;
  stageId?: number;
  title?: string;
  url?: string;
  type?: string;
  stageType?: string;
  stageNumber?: number | string;
  date?: string[];
  time?: { start?: string | null; end?: string | null } | null;
  distance?: number | string | null;
  totalElevation?: number | null;
  elevation?: number | null;
  location?: string[] | null;
  riderRanking?: DomRankingRow[];
  gcRanking?: DomRankingRow[];
  pointsRanking?: DomRankingRow[];
  mountainRanking?: DomRankingRow[];
  youthRanking?: DomRankingRow[];
  teamRanking?: DomRankingRow[];
}

interface DomEventData {
  id?: number;
  title?: string;
  url?: string;
  raceId?: number | string;
  category?: string;
  country?: DomCountry;
  gender?: DomGender;
  totalElevation?: number | null;
}

interface DomEditionData {
  id?: number;
  title?: string;
  url?: string;
  date?: string[];
  state?: string;
  totalElevation?: number | null;
  gcRanking?: DomRankingRow[];
  pointsRanking?: DomRankingRow[];
  mountainRanking?: DomRankingRow[];
  youthRanking?: DomRankingRow[];
  teamRanking?: DomRankingRow[];
  startList?: DomStartlistTeam[];
}

interface DomLiveblogListItem {
  id?: number;
  stageId?: number;
  title?: string;
  url?: string;
  liveblog?: string;
  stageType?: string;
  stageNumber?: number | string;
  date?: string[];
  time?: { start?: string | null; end?: string | null } | null;
  distance?: number | null;
  location?: string[] | null;
  race?: {
    id?: number;
    title?: string;
    raceId?: number | string;
    category?: string;
    country?: DomCountry;
    gender?: DomGender;
  };
  edition?: {
    id?: number;
    title?: string;
    url?: string;
    date?: string[];
  };
  riderRanking?: DomRankingRow[];
}

interface DomLiveblogFeed {
  id?: number;
  title?: string;
  livetiming?: {
    totalKm?: number | null;
    currentKm?: number | null;
    raceEmbedUrl?: string | null;
    expectedTimeStart?: string | null;
    expectedTimeFinish?: string | null;
  } | null;
  items?: Array<{
    id?: number;
    headline?: string;
    data?: {
      type?: string;
      payload?: {
        text?: string;
        "race-radio-level"?: string;
      };
    };
    dateCreated?: string;
  }>;
}

interface DomRiderData {
  id?: number;
  title?: string;
  url?: string;
  country?: DomCountry;
  firstName?: string;
  lastName?: string;
  image?: string;
  team?: DomTeamRef;
  gender?: DomGender;
  dateOfBirth?: string;
  birthPlace?: string;
  height?: number | null;
  weight?: number | null;
  uciRanking?: number | null;
  uciWins?: number | null;
  highlights?: Array<{
    title?: string;
    position?: number | string;
    editions?: string[];
    country?: DomCountry;
  }>;
  raceProgram?: Array<{
    title?: string;
    url?: string;
    date?: string[];
    dateStart?: string;
    dateEnd?: string;
    category?: string;
    country?: DomCountry;
  }>;
  results?: Record<
    string,
    Array<{
      overall?: {
        id?: number;
        title?: string;
        url?: string;
        raceId?: number | string;
        category?: string;
        country?: DomCountry;
        gender?: DomGender;
        date?: string[];
        ranking?: string | number;
      };
      stages?: Array<{
        title?: string;
        stageNumber?: number | string;
        date?: string[];
        ranking?: string | number;
      }>;
    }>
  >;
}

// ---------------------------------------------------------------------------
// Parsing Helpers
// ---------------------------------------------------------------------------

function mapDomGender(
  gender?: DomGender | null,
  categoryCode?: string | null
): Gender {
  if (categoryCode?.toUpperCase() === "MIXED") return "mixed";
  const short = (gender?.short ?? gender?.medium ?? "").toUpperCase();
  if (short === "W" || short === "WE" || short === "WU" || short === "WJ") {
    return "women";
  }
  const full = (gender?.full ?? "").toLowerCase();
  if (full.includes("women") || full.includes("female")) return "women";
  return "men";
}

function mapDomAgeCategory(categoryCode?: string | null): AgeCategory {
  const code = (categoryCode ?? "").toUpperCase();
  if (code === "MU" || code === "WU" || code.includes("U23")) return "u23";
  if (code === "MJ" || code === "WJ" || code.includes("JUN")) return "junior";
  return "elite";
}

function mapDomState(state?: string | null): RaceStatus | undefined {
  const lower = (state ?? "").toLowerCase();
  if (lower === "finished") return "finished";
  if (lower === "ongoing" || lower === "live") return "live";
  if (lower === "cancelled" || lower === "canceled") return "cancelled";
  if (lower === "upcoming") return "upcoming";
  return undefined;
}

function parseDomTimeToUtc(
  dateIso: string | null | undefined,
  timeStr: string | null | undefined
): string | null {
  if (!timeStr) return null;
  const trimmed = timeStr.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}T/.test(trimmed)) {
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? null : d.toISOString();
  }
  if (dateIso && /^\d{1,2}:\d{2}/.test(trimmed)) {
    return localDateTimeToUtcIso(dateIso, trimmed.slice(0, 5), "Europe/Berlin");
  }
  return null;
}

function parseNumberOrNull(val: unknown): number | null {
  if (typeof val === "number") return Number.isFinite(val) ? val : null;
  if (typeof val === "string") {
    const cleaned = val.trim().replace(",", ".");
    const n = Number(cleaned);
    return Number.isFinite(n) ? n : null;
  }
  return null;
}

function extractFcRiderIdFromImage(imageUrl?: string | null): string | undefined {
  if (!imageUrl) return undefined;
  const m = /\/(\d+)(?:\.[a-z]+)?$/i.exec(imageUrl.trim());
  return m ? m[1] : undefined;
}

function stripHtmlToText(html: string): string {
  const $ = cheerio.load(`<div>${html}</div>`);
  return $("div").text().replace(/\s+/g, " ").trim();
}

export function normalizeDomResultRow(
  row: DomRankingRow,
  isTeamClassification: boolean = false
): {
  rank: number | null;
  rankLabel: string | null;
  riderName: string;
  riderSlug: string;
  riderNationality: string | null;
  teamName: string | null;
  teamSlug: string | null;
  timeText: string | null;
  timeSeconds: number | null;
  points: number | null;
  riderUrl: string | null;
  fcRiderId: string | undefined;
} | null {
  const rawName = (
    row.title?.trim() ||
    row.name?.trim() ||
    [row.firstName, row.lastName].filter(Boolean).join(" ").trim() ||
    ""
  )
    .replace(/\s+/g, " ")
    .trim();
  if (!rawName) return null;

  // NEVER run rider name reversal ("SURNAME Firstname") on team classification rows!
  // Otherwise "UAE Team Emirates-XRG" / "EF Education-EasyPost" get flipped!
  const norm = isTeamClassification
    ? { fullName: rawName, slug: toSlug(rawName) }
    : normalizeRiderName(rawName, row.firstName, row.lastName);
  const rawRank = row.ranking ?? row.position;
  const numericRank =
    typeof rawRank === "number"
      ? rawRank
      : typeof rawRank === "string" && /^\d+$/.test(rawRank.trim())
        ? Number.parseInt(rawRank.trim(), 10)
        : null;
  const rankLabel =
    rawRank !== undefined && rawRank !== null && String(rawRank).trim()
      ? String(rawRank).trim()
      : null;

  const teamName = row.team?.name?.trim() || row.team?.title?.trim() || null;
  const teamSlug = teamName ? toSlug(teamName) : null;
  const timeSec = parseNumberOrNull(row.time);
  const points = parseNumberOrNull(row.points);
  const fcId =
    row.riderId !== undefined
      ? String(row.riderId)
      : row.cyclingExternalId !== undefined
        ? String(row.cyclingExternalId)
        : undefined;

  return {
    rank: numericRank,
    rankLabel,
    riderName: norm.fullName,
    riderSlug: norm.slug,
    riderNationality: resolveCountryCode(
      row.country?.short ?? row.country?.full
    ),
    teamName,
    teamSlug,
    timeText: row.readableTime?.trim() || null,
    timeSeconds: timeSec !== null ? Math.round(timeSec) : null,
    points,
    riderUrl: resolveUrl(row.url, DOMESTIQUE_BASE),
    fcRiderId: fcId,
  };
}

// ---------------------------------------------------------------------------
// 1. Calendar & Results Sync (2025, 2026, 2027)
// ---------------------------------------------------------------------------

async function syncDomestiqueCalendars(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  const years = [2025, 2026, 2027];
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const year of years) {
    try {
      const url = `${DOMESTIQUE_BASE}/en/cycling-races/${year}/`;
      const { text } = await fetchText(url, { minDelayMs: 400 });
      const calendarObj = extractJsVarJson<
        Record<string, DomCalendarEntry> | DomCalendarEntry[]
      >(text, "race_calendar");

      if (!calendarObj) {
        errors.push(`Domestique calendar ${year}: var race_calendar not found`);
        continue;
      }

      const entries = Array.isArray(calendarObj)
        ? calendarObj
        : Object.values(calendarObj);

      for (const item of entries) {
        const title = item?.title?.trim();
        const startDate =
          item?.dateStart?.slice(0, 10) || item?.date?.[0]?.slice(0, 10);
        if (!title || !startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
          continue;
        }
        processed++;

        const endDate =
          item?.dateEnd?.slice(0, 10) ||
          item?.date?.[item.date.length - 1]?.slice(0, 10) ||
          startDate;
        const gender = mapDomGender(item.gender, item.categoryCode);
        const ageCategory = mapDomAgeCategory(item.categoryCode);
        const countryCode = resolveCountryCode(
          item.country?.short ?? item.country?.full
        );
        const raceUrl = resolveUrl(item.url, DOMESTIQUE_BASE);
        const fcRaceId =
          item.cyclingExternalId !== null &&
          item.cyclingExternalId !== undefined &&
          String(item.cyclingExternalId).trim()
            ? String(item.cyclingExternalId).trim()
            : undefined;

        const leader = item.leader ?? null;
        let winnerName: string | null = null;
        let winnerSlug: string | null = null;
        let winnerNationality: string | null = null;
        let winnerTeam: string | null = null;
        let winnerRiderId: number | null = null;

        if (leader) {
          const norm = normalizeRiderName(
            leader.title ||
              [leader.firstName, leader.lastName].filter(Boolean).join(" "),
            leader.firstName,
            leader.lastName
          );
          if (norm.fullName) {
            winnerName = norm.fullName;
            winnerSlug = norm.slug;
            winnerNationality = resolveCountryCode(
              leader.country?.short ?? leader.iso ?? leader.country?.full
            );
            winnerTeam =
              leader.team?.name?.trim() || leader.team?.title?.trim() || null;

            let teamId: number | null = null;
            if (winnerTeam && !isNationalTeamName(winnerTeam)) {
              const tRes = upsertTeamNormalized(
                {
                  name: winnerTeam,
                  code: leader.team?.uciCode?.trim() || null,
                  countryCode: leader.team?.iso ?? leader.team?.country?.short,
                  discipline: "road",
                  gender,
                  season: year,
                  sourceKey: "domestique",
                },
                database
              );
              teamId = tRes.team.id;
            }

            const rRes = upsertRiderNormalized(
              {
                fullName: norm.fullName,
                firstName: norm.firstName,
                lastName: norm.lastName,
                slug: norm.slug,
                nationality: winnerNationality,
                gender,
                birthDate: leader.birthDate?.slice(0, 10) || null,
                teamId,
                teamName: winnerTeam,
                discipline: "road",
                sourceKey: "domestique",
                sourceUrl: resolveUrl(leader.url, DOMESTIQUE_BASE),
              },
              database
            );
            winnerRiderId = rRes?.rider.id ?? null;
          }
        }

        const isStageRace = endDate > startDate;
        const { race } = upsertRaceNormalized(
          {
            name: title,
            season: year,
            discipline: "road",
            gender,
            ageCategory,
            uciClass: item.category?.trim() || null,
            countryCode,
            countryName: item.country?.full?.trim() || null,
            startDate,
            endDate,
            isStageRace,
            status: mapDomState(item.state),
            winnerName,
            winnerSlug,
            winnerNationality,
            winnerTeam,
            sourceKey: "domestique",
            sourceUrl: raceUrl,
            extraSourceUrls: fcRaceId ? { fcRaceId } : undefined,
          },
          database
        );
        upserted++;

        // Record race history & initial winner result for finished races
        if (winnerName && (item.state === "finished" || race.status === "finished")) {
          upsertRaceHistoryEntry(
            {
              seriesSlug: race.seriesSlug,
              year,
              raceName: race.name,
              winnerName,
              winnerSlug,
              winnerNationality,
              winnerTeam,
              source: "domestique",
            },
            database
          );

          const existingRes = database
            .select({ id: raceResults.id })
            .from(raceResults)
            .where(eq(raceResults.raceId, race.id))
            .limit(1)
            .get();

          if (!existingRes) {
            database
              .insert(raceResults)
              .values({
                raceId: race.id,
                stageId: null,
                classification: isStageRace ? "gc" : "result",
                rank: 1,
                rankLabel: "1",
                riderId: winnerRiderId,
                riderName: winnerName,
                riderSlug: winnerSlug,
                riderNationality: winnerNationality,
                teamName: winnerTeam,
                teamSlug: winnerTeam ? toSlug(winnerTeam) : null,
                timeText: null,
                gapSeconds: 0,
                source: "domestique",
              })
              .run();
          }
        }
      }
    } catch (error) {
      errors.push(
        `Domestique calendar ${year}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 2. How to Watch TV Broadcast Guides Sync
// ---------------------------------------------------------------------------

export interface ParsedHowToWatchBroadcast {
  regionRaw: string;
  networks: string[];
  accessHint?: TvAccessType;
}

export interface ParsedHowToWatchArticle {
  title: string;
  startTimesCet: Array<{ label: string; timeHHMM: string }>;
  rows: ParsedHowToWatchBroadcast[];
}

/**
 * Pure HTML parser for Domestique "How to watch ..." articles (exported for unit tests).
 * Strictly scopes to `div[data-col="main"] table.w-full`, skips duplicate header rows,
 * strips VPN/WhatsApp affiliate noise, and detects Free vs Paid hints from prose.
 */
export function parseDomestiqueHowToWatchHtml(html: string): ParsedHowToWatchArticle {
  const $ = cheerio.load(html);
  const title =
    $("h1[data-page-title]").first().text().trim() ||
    $("h1").first().text().trim() ||
    "";

  const mainRoot = $('div[data-col="main"]').first();
  const scope = mainRoot.length > 0 ? mainRoot : $("main").first();
  const root = scope.length > 0 ? scope : $("body");

  // Collect clean prose paragraphs (stop/skip VPN & WhatsApp sections)
  const cleanParagraphs: string[] = [];
  let inNoiseSection = false;
  root.find("h2, h3, p, li").each((_idx, el) => {
    const tag = el.tagName?.toLowerCase();
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (!text) return;

    if (tag === "h2" || tag === "h3") {
      inNoiseSection = /while abroad|whatsapp|vpn|expressvpn|surfshark/i.test(text);
      return;
    }
    if (inNoiseSection) return;
    if (/expressvpn|surfshark|nordvpn|whatsapp/i.test(text)) return;
    cleanParagraphs.push(text);
  });

  const proseText = cleanParagraphs.join("\n");

  // Extract CET/CEST start times from prose
  const startTimesCet: Array<{ label: string; timeHHMM: string }> = [];
  const timeRegex =
    /(?:(elite\s+(?:women|men)['’]?s?\s*start|start|coverage\s+starts?|broadcast\s+starts?)[^:\n]{0,25}:?\s*)?(\b\d{1,2}:\d{2})\s*(?:CET|CEST|MEZ|MESZ)\b/gi;
  let tm: RegExpExecArray | null;
  while ((tm = timeRegex.exec(proseText)) !== null) {
    const label = (tm[1] ?? "Start").trim();
    const timeHHMM = tm[2];
    if (!startTimesCet.some((s) => s.timeHHMM === timeHHMM && s.label === label)) {
      startTimesCet.push({ label, timeHHMM });
    }
  }

  // Detect broadcaster-level free/paid prose hints
  const detectProseAccessHint = (networkName: string): TvAccessType | undefined => {
    const escaped = networkName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const matchingLines = cleanParagraphs.filter((p) =>
      new RegExp(escaped, "i").test(p)
    );
    if (matchingLines.length === 0) return undefined;
    const joined = matchingLines.join(" ").toLowerCase();
    if (/\bfree\b|free-to-air|for free|without a subscription/.test(joined)) {
      return "free";
    }
    if (/\bsubscription\b|a month|per month|£\d|\$\d|€\d|\bpaid\b/.test(joined)) {
      return /hbo|max|discovery|flobikes|peacock|stan/.test(networkName.toLowerCase())
        ? "stream"
        : "pay";
    }
    return undefined;
  };

  const REGION_HEADER_RE =
    /\b(country|region|location|territory|nation|where|area)\b/i;
  const BROADCASTER_HEADER_RE =
    /\b(broadcaster|broadcasters|channel|channels|tv|stream|streaming|watch|network|networks|coverage|platform|platforms)\b/i;
  const DISALLOWED_TABLE_HEADER_RE =
    /\b(stage|stages|date|distance|km|start|finish|route|profile|rider|riders|uci|gen|team|teams|winner|points|race|races|event|events|category|discipline)\b/i;

  // Locate ONLY Country/Region -> Broadcaster tables inside main content
  const rows: ParsedHowToWatchBroadcast[] = [];
  root.find("table.w-full, table").each((_tIdx, tableEl) => {
    const $table = $(tableEl);
    let headerCells = $table
      .find("thead tr:first-child th, thead tr:first-child td")
      .map((_i, th) => $(th).text().replace(/\s+/g, " ").trim().toLowerCase())
      .get();

    if (headerCells.length === 0) {
      headerCells = $table
        .find("tr:first-child th, tr:first-child td")
        .map((_i, th) => $(th).text().replace(/\s+/g, " ").trim().toLowerCase())
        .get();
    }

    // Some editorial articles put the actual header in tbody tr:first-child
    const firstBodyCells = $table
      .find("tbody tr:first-child td, tbody tr:first-child th")
      .map((_i, td) => $(td).text().replace(/\s+/g, " ").trim().toLowerCase())
      .get();

    const effectiveHeaders =
      headerCells.length >= 2 &&
      (REGION_HEADER_RE.test(headerCells[0]) ||
        DISALLOWED_TABLE_HEADER_RE.test(headerCells.join(" ")))
        ? headerCells
        : firstBodyCells;

    if (effectiveHeaders.length < 2) return;

    const col0Header = effectiveHeaders[0];
    const col1Header = effectiveHeaders[1];

    // Explicitly reject stage schedules, calendars, and trending-rider tables
    if (
      DISALLOWED_TABLE_HEADER_RE.test(col0Header) ||
      effectiveHeaders.some((h) => /\b(uci|gen|stage|distance|km|start|finish|route)\b/i.test(h))
    ) {
      return;
    }

    // Require col 0 to be a Country/Region/Location header AND col 1 to be a Broadcaster/TV/Stream header
    if (
      !REGION_HEADER_RE.test(col0Header) ||
      !BROADCASTER_HEADER_RE.test(col1Header)
    ) {
      return;
    }

    const bodyRows = $table.find("tbody tr");
    if (bodyRows.length === 0) return;

    bodyRows.each((_rIdx, trEl) => {
      const cells = $(trEl)
        .find("td")
        .map((_cIdx, td) => $(td).text().replace(/\s+/g, " ").trim())
        .get();
      if (cells.length < 2) return;

      const regionRaw = cells[0];
      const broadcasterRaw = cells[1];
      if (!regionRaw || !broadcasterRaw) return;

      // Skip duplicate editorial header row inside <tbody> (per source-specs.md!)
      if (/^(country|location|region|territory)\b/i.test(regionRaw)) return;
      if (/^broadcaster/i.test(broadcasterRaw)) return;

      // Reject stage numbers ("10".."21"), dates, or non-geographic rows
      if (
        /^\d+$/.test(regionRaw) ||
        /^stage\s*\d+/i.test(regionRaw) ||
        /^\d{1,2}[./-]\d{1,2}/.test(regionRaw) ||
        parseRegionToCountryCodes(regionRaw).length === 0
      ) {
        return;
      }

      const networks = broadcasterRaw
        .split(/\s*\/\s*|\s*;\s*/)
        .map((n) => n.trim())
        .filter(
          (n) =>
            n.length > 0 &&
            n.length <= 65 &&
            !/^tbc$|^tba$|-$/i.test(n) &&
            !/^\d+$/.test(n) &&
            !/\b\d+(?:[.,]\d+)?\s*km\b/i.test(n)
        );

      if (networks.length === 0) return;

      const hints = networks.map((n) => detectProseAccessHint(n)).filter(Boolean);
      const accessHint = hints.length > 0 ? hints[0] : undefined;

      rows.push({
        regionRaw,
        networks,
        accessHint,
      });
    });
  });

  return { title, startTimesCet, rows };
}

function cleanArticleTitleToRaceQuery(title: string): {
  query: string;
  year: number | null;
  genderHint: Gender | null;
} {
  const yearMatch = /\b(202[4-9])\b/.exec(title);
  const year = yearMatch ? Number(yearMatch[1]) : null;
  const lower = title.toLowerCase();
  const genderHint: Gender | null =
    /\b(women|femmes|donne|femenina)\b/.test(lower)
      ? "women"
      : /\bmen['’]?s?\b/.test(lower)
        ? "men"
        : null;

  const query = title
    .replace(/^how to watch\s*(?:the\s*)?/i, "")
    .replace(/:\s*(?:streaming|tv|live|schedule|broadcasters?).*$/i, "")
    .replace(/\b(?:live\s*stream|streaming|tv|broadcast|schedule|by\s*country|free|online)\b.*$/i, "")
    .replace(/\b202\d(?:[-/]\d{2,4})?\b/g, "")
    .replace(/\s+/g, " ")
    .trim();

  return { query, year, genderHint };
}

function matchArticleToRaces(
  articleTitle: string,
  postDateIso: string,
  database: AppDatabase
): RaceRow[] {
  const { query, year, genderHint } = cleanArticleTitleToRaceQuery(articleTitle);
  if (!query || query.length < 3) return [];

  // Search races within +/- 45 days of article postDate
  const fromDate = addDaysIso(postDateIso, -15);
  const toDate = addDaysIso(postDateIso, 45);

  const candidates = database
    .select()
    .from(races)
    .where(and(gte(races.endDate, fromDate), lte(races.startDate, toDate)))
    .all();

  const scored: Array<{ race: RaceRow; score: number }> = [];
  for (const cand of candidates) {
    if (year && cand.season !== year && cand.season !== year + 1) continue;
    if (genderHint && cand.gender !== genderHint) continue;
    const sim = computeRaceNameSimilarity(query, cand.name);
    if (sim >= 0.6) {
      scored.push({ race: cand, score: sim });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  if (scored.length === 0) return [];

  const topScore = scored[0].score;
  // Return top matching race (plus matching women/men counterpart if same score & event)
  return scored
    .filter((s) => s.score >= topScore - 0.05)
    .slice(0, 2)
    .map((s) => s.race);
}

const EUROPEAN_EXPANSION_COUNTRIES = ["DE", "AT", "CH", "NL", "FR", "IT", "ES", "BE"];

async function syncDomestiqueHowToWatch(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  try {
    const { text: indexHtml } = await fetchText(
      `${DOMESTIQUE_BASE}/en/how-to-watch/?page=1`,
      { minDelayMs: 400 }
    );

    const overview = extractJsVarJson<DomContentOverview>(
      indexHtml,
      "contentitems_overview"
    );
    const items = Array.isArray(overview?.content) ? overview.content : [];

    // Limit to 20 most recent articles to stay polite & fast
    const articles = items
      .filter((item) => Boolean(item.url) && Boolean(item.title))
      .slice(0, 20);

    for (const art of articles) {
      const articleUrl = resolveUrl(art.url, DOMESTIQUE_BASE);
      if (!articleUrl) continue;
      processed++;

      try {
        const { text: artHtml } = await fetchText(articleUrl, {
          minDelayMs: 400,
        });
        const parsed = parseDomestiqueHowToWatchHtml(artHtml);
        if (parsed.rows.length === 0) continue;

        const postDateIso =
          art.postDate?.slice(0, 10) && /^\d{4}-\d{2}-\d{2}$/.test(art.postDate.slice(0, 10))
            ? art.postDate.slice(0, 10)
            : getTodayIso();

        const matchedRaces = matchArticleToRaces(
          parsed.title || art.title || "",
          postDateIso,
          database
        );

        const explicitCountriesInTable = new Set<string>();
        for (const r of parsed.rows) {
          for (const c of parseRegionToCountryCodes(r.regionRaw)) {
            explicitCountriesInTable.add(c.code);
          }
        }

        const buildBroadcastRowsForTarget = (
          raceId: number | null,
          raceNameFallback: string | null,
          dateIso: string,
          gender?: string
        ): NormalizedTvBroadcastEntry[] => {
          // Pick gender-matching start time if available
          let startTimeUtc: string | null = null;
          if (parsed.startTimesCet.length > 0) {
            const matchTime =
              parsed.startTimesCet.find((t) =>
                gender === "women"
                  ? /women/i.test(t.label)
                  : gender === "men"
                    ? /\bmen\b/i.test(t.label)
                    : true
              ) ?? parsed.startTimesCet[0];
            startTimeUtc = localDateTimeToUtcIso(
              dateIso,
              matchTime.timeHHMM,
              "Europe/Berlin"
            );
          }

          const entries: NormalizedTvBroadcastEntry[] = [];
          for (const row of parsed.rows) {
            const regions = parseRegionToCountryCodes(row.regionRaw);
            for (const reg of regions) {
              // If table lists generic "Europe", expand to major European countries not already explicitly listed
              const targetCodes =
                reg.code === "EU"
                  ? [
                      "EU",
                      ...EUROPEAN_EXPANSION_COUNTRIES.filter(
                        (c) => !explicitCountriesInTable.has(c)
                      ),
                    ]
                  : [reg.code];

              for (const network of row.networks) {
                const meta = normalizeBroadcasterMeta(network, row.accessHint);
                for (const cc of targetCodes) {
                  entries.push({
                    raceId,
                    raceNameFallback,
                    countryCode: cc,
                    broadcaster: meta.canonicalName,
                    accessType: meta.accessType,
                    startTimeUtc,
                    date: dateIso,
                    streamUrl: meta.streamUrl,
                    guideUrl: articleUrl,
                    notes:
                      parsed.startTimesCet.length > 0
                        ? `Guide: ${parsed.startTimesCet.map((t) => `${t.label} ${t.timeHHMM} CET`).join(" | ")}`
                        : null,
                  });
                }
              }
            }
          }
          return entries;
        };

        if (matchedRaces.length > 0) {
          for (const race of matchedRaces) {
            const entries = buildBroadcastRowsForTarget(
              race.id,
              null,
              race.startDate,
              race.gender
            );
            upserted += upsertTvBroadcastsForSource(
              "domestique",
              entries,
              { raceId: race.id },
              database
            );
          }
        } else {
          // Skip editorial roundup headlines that did not match any specific race
          const rawTitle = (parsed.title || art.title || "").trim();
          const cleaned = cleanArticleTitleToRaceQuery(rawTitle).query;
          const isEditorialRoundup =
            !/\bhow\s+to\s+watch\b|\bwhere\s+to\s+watch\b/i.test(rawTitle) ||
            /\b(festive|period|holiday|christmas|weekend|roundup|season|calendar|over\s+the|all\s+the|battle|duel)\b/i.test(
              rawTitle
            ) ||
            !cleaned ||
            cleaned.length > 55 ||
            cleaned.split(/\s+/).length > 7;

          if (!isEditorialRoundup) {
            const entries = buildBroadcastRowsForTarget(
              null,
              cleaned,
              postDateIso
            );
            if (entries.length > 0) {
              upserted += upsertTvBroadcastsForSource(
                "domestique",
                entries,
                { date: postDateIso, raceNameFallback: cleaned },
                database
              );
            }
          }
        }
      } catch (error) {
        errors.push(
          `Domestique HTW (${articleUrl}): ${error instanceof Error ? error.message : String(error)}`
        );
      }
    }
  } catch (error) {
    errors.push(
      `Domestique HTW index: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 3. Live Cycling & Liveblogs Sync
// ---------------------------------------------------------------------------

async function syncDomestiqueLiveblogs(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const todayIso = getTodayIso();

  try {
    const { text: html } = await fetchText(`${DOMESTIQUE_BASE}/en/live-cycling/`, {
      minDelayMs: 400,
    });
    const liveblogs = extractJsVarJson<DomLiveblogListItem[]>(html, "liveblogs");
    if (!Array.isArray(liveblogs)) {
      return { processed: 0, upserted: 0, errors };
    }

    const recentItems = liveblogs.slice(0, 15);
    let detailedFetches = 0;

    for (const item of recentItems) {
      const raceTitle = item.race?.title?.trim() || item.edition?.title?.trim();
      const dateIso =
        item.date?.[0]?.slice(0, 10) || item.edition?.date?.[0]?.slice(0, 10);
      if (!raceTitle || !dateIso) continue;
      processed++;

      const gender = mapDomGender(item.race?.gender);
      const stageName =
        item.title && item.title.toLowerCase() !== "race"
          ? item.title.trim()
          : null;
      const liveblogUrl = resolveUrl(item.liveblog, DOMESTIQUE_BASE);
      const racePageUrl = resolveUrl(item.url ?? item.edition?.url, DOMESTIQUE_BASE);
      const routeSummary =
        Array.isArray(item.location) && item.location.length > 0
          ? item.location.filter(Boolean).join(" → ")
          : null;

      // Match to DB race
      const candidates = database
        .select()
        .from(races)
        .where(
          and(
            eq(races.discipline, "road"),
            eq(races.gender, gender),
            lte(races.startDate, addDaysIso(dateIso, 2)),
            gte(races.endDate, addDaysIso(dateIso, -2))
          )
        )
        .all();

      const matchedRace =
        candidates.find((c) => {
          const urls = safeJsonParse<SourceUrlsMap>(c.sourceUrlsJson, {});
          if (item.race?.raceId && urls.fcRaceId === String(item.race.raceId)) {
            return true;
          }
          return computeRaceNameSimilarity(raceTitle, c.name) >= 0.65;
        }) ?? null;

      if (matchedRace && liveblogUrl) {
        database
          .update(races)
          .set({
            liveBlogUrl: liveblogUrl,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(races.id, matchedRace.id))
          .run();
      }

      const trackerLinks: TrackerLink[] = [];
      if (liveblogUrl) {
        trackerLinks.push({
          label: "Domestique Liveblog",
          url: liveblogUrl,
          type: "live_blog",
        });
      }
      if (racePageUrl) {
        trackerLinks.push({
          label: "Domestique Race Center",
          url: racePageUrl,
          type: "other",
        });
      }

      const podium: PodiumEntry[] = (item.riderRanking ?? [])
        .slice(0, 3)
        .map((r, idx) => {
          const norm = normalizeDomResultRow(r);
          return {
            rank: norm?.rank ?? idx + 1,
            riderName: norm?.riderName ?? "Unknown",
            riderSlug: norm?.riderSlug ?? null,
            riderNationality: norm?.riderNationality ?? null,
            teamName: norm?.teamName ?? null,
            teamSlug: norm?.teamSlug ?? null,
            timeText: norm?.timeText ?? null,
            gapSeconds: null,
          };
        })
        .filter((p) => p.riderName !== "Unknown");

      let liveUpdates: LiveUpdateItem[] = [];
      let distanceKm = item.distance ?? null;
      let kmRemaining: number | null = null;
      let progressPct: number | null = null;
      let startTimeUtc = parseDomTimeToUtc(dateIso, item.time?.start);
      let isLiveFlag = false;

      // Fetch detailed liveblog feed for today's events or top 4 recent liveblogs
      if (liveblogUrl && (dateIso === todayIso || detailedFetches < 4)) {
        detailedFetches++;
        try {
          const { text: lbHtml } = await fetchText(liveblogUrl, {
            minDelayMs: 400,
          });
          const $ = cheerio.load(lbHtml);
          const lbEl = $(".js-liveblog-page").first();
          const lbType = lbEl.attr("data-type") ?? "";
          const dataFeed = lbEl.attr("data-feed") ?? "";
          const stageViewerUrl = lbEl.attr("data-stage-viewer-url") ?? "";
          isLiveFlag = lbEl.attr("data-islive") === "true";

          if (stageViewerUrl) {
            trackerLinks.push({
              label: "Peloton Live Tracker",
              url: stageViewerUrl,
              type: "live_timing",
            });
          }

          if (lbType === "default" && dataFeed) {
            const feedUrl = resolveUrl(dataFeed, DOMESTIQUE_BASE);
            if (feedUrl) {
              const feed = await fetchJson<DomLiveblogFeed>(feedUrl, {
                minDelayMs: 350,
              });
              if (feed.livetiming) {
                const lt = feed.livetiming;
                if (lt.totalKm && lt.totalKm > 0) {
                  distanceKm = lt.totalKm;
                }
                if (
                  lt.totalKm &&
                  lt.totalKm > 0 &&
                  lt.currentKm !== null &&
                  lt.currentKm !== undefined
                ) {
                  kmRemaining = Math.max(
                    0,
                    Number((lt.totalKm - lt.currentKm).toFixed(1))
                  );
                  progressPct = Math.min(
                    100,
                    Math.max(0, Math.round((lt.currentKm / lt.totalKm) * 100))
                  );
                }
                if (lt.expectedTimeStart) {
                  const parsedStart = new Date(lt.expectedTimeStart);
                  if (!Number.isNaN(parsedStart.getTime())) {
                    startTimeUtc = parsedStart.toISOString();
                  }
                }
                if (lt.raceEmbedUrl) {
                  trackerLinks.push({
                    label: "Official Live Timing",
                    url: lt.raceEmbedUrl,
                    type: "live_timing",
                  });
                }
              }

              if (Array.isArray(feed.items)) {
                liveUpdates = feed.items
                  .slice(0, 25)
                  .map((entry): LiveUpdateItem | null => {
                    const bodyText = entry.data?.payload?.text
                      ? stripHtmlToText(entry.data.payload.text)
                      : "";
                    const combined = [entry.headline?.trim(), bodyText]
                      .filter(Boolean)
                      .join(" — ");
                    if (!combined) return null;
                    return {
                      timeUtc: entry.dateCreated ?? null,
                      timeLabel: entry.dateCreated
                        ? entry.dateCreated.slice(11, 16)
                        : null,
                      text: combined.slice(0, 500),
                      type:
                        /finish|wins|victory/i.test(combined)
                          ? "finish"
                          : /attack|accelerates|solo/i.test(combined)
                            ? "attack"
                            : /crash|down/i.test(combined)
                              ? "crash"
                              : /sprint/i.test(combined)
                                ? "sprint"
                                : "info",
                    };
                  })
                  .filter((u): u is LiveUpdateItem => u !== null);
              }
            }
          }
        } catch (error) {
          errors.push(
            `Domestique liveblog detail (${liveblogUrl}): ${error instanceof Error ? error.message : String(error)}`
          );
        }
      }

      let status: LiveEventStatus = "recent";
      if (dateIso === todayIso) {
        if (isLiveFlag) {
          status = "live";
        } else if (podium.length > 0) {
          status = "finished_today";
        } else {
          status = "upcoming_today";
        }
      } else if (dateIso < todayIso) {
        status = "recent";
        if (podium.length > 0) {
          progressPct = 100;
          kmRemaining = 0;
        } else {
          progressPct = null;
          kmRemaining = null;
        }
      } else if (isLiveFlag && dateIso > addDaysIso(todayIso, -2)) {
        status = "live";
      }

      const eventSlug = toSlug(
        `${raceTitle}-${gender}-${dateIso}${stageName ? `-${stageName}` : ""}`
      );

      upsertLiveEventNormalized(
        {
          raceId: matchedRace?.id ?? null,
          slug: eventSlug,
          raceName: raceTitle,
          stageName,
          discipline: "road",
          gender,
          uciClass: item.race?.category?.trim() || matchedRace?.uciClass || null,
          date: dateIso,
          startTimeUtc,
          status,
          routeSummary,
          distanceKm,
          kmRemaining,
          progressPct,
          trackerLinks,
          liveUpdates,
          podium,
          source: "domestique",
        },
        database
      );
      upserted++;
    }
  } catch (error) {
    errors.push(
      `Domestique live-cycling: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 4. On-Demand Deep Hydrator: Road Race Edition
// ---------------------------------------------------------------------------

function computeGapSeconds(
  rank: number | null,
  timeSec: number | null,
  leaderSec: number | null
): number | null {
  if (rank === 1) return 0;
  if (timeSec === null || leaderSec === null) return null;
  const diff = timeSec - leaderSec;
  return diff >= 0 ? diff : null;
}

export async function hydrateDomestiqueRace(
  raceRow: RaceRow,
  database: AppDatabase = getDb()
): Promise<{
  hydrated: boolean;
  stagesCount: number;
  resultsCount: number;
  startlistCount: number;
  error?: string;
}> {
  const sourceUrls = safeJsonParse<SourceUrlsMap>(raceRow.sourceUrlsJson, {});
  const targetUrl =
    sourceUrls.domestique ||
    `${DOMESTIQUE_BASE}/en/cycling-races/${raceRow.seriesSlug}/${raceRow.season}/`;

  try {
    const { text: html, finalUrl } = await fetchText(targetUrl, {
      minDelayMs: 350,
      maxBytes: 16 * 1024 * 1024, // Grand Tour pages can reach ~7 MB
      timeoutMs: 25_000,
    });

    const eventData = extractJsVarJson<DomEventData>(html, "event_data");
    const editionData = extractJsVarJson<DomEditionData>(html, "edition_data");
    const stagesData = extractJsVarJson<DomStage[]>(html, "stages");

    if (!editionData && !stagesData) {
      return {
        hydrated: false,
        stagesCount: 0,
        resultsCount: 0,
        startlistCount: 0,
        error: `No edition_data or stages found at ${finalUrl}`,
      };
    }

    const stageList = Array.isArray(stagesData) ? stagesData : [];
    const isStageRace =
      stageList.length > 1 ||
      raceRow.isStageRace ||
      raceRow.endDate > raceRow.startDate;

    const rawTotalDistance =
      stageList.length === 1
        ? parseNumberOrNull(stageList[0].distance)
        : stageList.reduce((acc, s) => acc + (parseNumberOrNull(s.distance) ?? 0), 0) ||
          null;
    const totalDistance =
      rawTotalDistance !== null ? Number(rawTotalDistance.toFixed(1)) : null;
    const totalElevation =
      editionData?.totalElevation ??
      eventData?.totalElevation ??
      (stageList.length === 1
        ? stageList[0].totalElevation ?? stageList[0].elevation ?? null
        : null);

    let stagesCount = 0;
    let resultsCount = 0;
    let startlistCount = 0;

    // Helper to resolve/seed a rider in SQLite and return id
    const riderIdCache = new Map<string, number>();
    const ensureRider = (
      normRow: NonNullable<ReturnType<typeof normalizeDomResultRow>>,
      gender: Gender
    ): number | null => {
      const cached = riderIdCache.get(normRow.riderSlug);
      if (cached !== undefined) return cached;
      const res = upsertRiderNormalized(
        {
          fullName: normRow.riderName,
          slug: normRow.riderSlug,
          nationality: normRow.riderNationality,
          gender,
          teamName: normRow.teamName,
          discipline: "road",
          sourceKey: "domestique",
          sourceUrl: normRow.riderUrl,
          extraSourceUrls: normRow.fcRiderId
            ? { fcRiderId: normRow.fcRiderId }
            : undefined,
        },
        database
      );
      if (res) {
        riderIdCache.set(normRow.riderSlug, res.rider.id);
        return res.rider.id;
      }
      return null;
    };

    const gender = (raceRow.gender as Gender) || "men";

    database.transaction((tx) => {
      // Clear existing stages/results/startlist before writing authoritative hydrated set
      tx.delete(raceResults).where(eq(raceResults.raceId, raceRow.id)).run();
      tx.delete(stages).where(eq(stages.raceId, raceRow.id)).run();

      // 1. Insert stages & stage results
      for (let idx = 0; idx < stageList.length; idx++) {
        const st = stageList[idx];
        const stageDate = st.date?.[0]?.slice(0, 10) || raceRow.startDate;
        const stageNum =
          st.stageNumber !== undefined && st.stageNumber !== null
            ? String(st.stageNumber)
            : String(idx + 1);
        const startLoc = st.location?.[0]?.trim() || null;
        const finishLoc = st.location?.[1]?.trim() || null;
        const stageDist = parseNumberOrNull(st.distance);
        const stageElev = st.totalElevation ?? st.elevation ?? null;
        const profType = normalizeProfileType(st.type, "road");
        const profilePoints = generateDefaultProfilePoints(
          profType,
          stageDist,
          stageElev
        );

        const stageRanking = Array.isArray(st.riderRanking)
          ? st.riderRanking
          : [];
        const stageWinner =
          stageRanking.length > 0 ? normalizeDomResultRow(stageRanking[0]) : null;

        const stageStatus: RaceStatus = stageWinner
          ? "finished"
          : stageDate < getTodayIso()
            ? "finished"
            : stageDate === getTodayIso()
              ? "live"
              : "upcoming";

        const insertedStage = tx
          .insert(stages)
          .values({
            raceId: raceRow.id,
            stageNumber: stageNum,
            stageOrder: idx + 1,
            name:
              st.title?.trim() ||
              (isStageRace ? `Stage ${stageNum}` : raceRow.name),
            date: stageDate,
            startTimeUtc: parseDomTimeToUtc(stageDate, st.time?.start),
            endTimeUtc: parseDomTimeToUtc(stageDate, st.time?.end),
            startLocation: startLoc,
            finishLocation: finishLoc,
            distanceKm: stageDist,
            elevationM: stageElev,
            profileType: profType,
            profilePointsJson: JSON.stringify(profilePoints),
            status: stageStatus,
            winnerName: stageWinner?.riderName ?? null,
            winnerSlug: stageWinner?.riderSlug ?? null,
            winnerTeam: stageWinner?.teamName ?? null,
            sourceUrl: resolveUrl(st.url, DOMESTIQUE_BASE),
          })
          .returning()
          .get();
        stagesCount++;

        // Insert stage results (top 100 per stage) or one-day race results (top 150)
        const classification: ClassificationType = isStageRace
          ? "stage"
          : "result";
        const limit = isStageRace ? 80 : 150;
        const leaderSec =
          stageRanking.length > 0
            ? parseNumberOrNull(stageRanking[0].time)
            : null;

        for (const rawRow of stageRanking.slice(0, limit)) {
          const norm = normalizeDomResultRow(rawRow);
          if (!norm) continue;
          const riderId = ensureRider(norm, gender);
          tx.insert(raceResults)
            .values({
              raceId: raceRow.id,
              stageId: insertedStage.id,
              classification,
              rank: norm.rank,
              rankLabel: norm.rankLabel,
              riderId,
              riderName: norm.riderName,
              riderSlug: norm.riderSlug,
              riderNationality: norm.riderNationality,
              teamName: norm.teamName,
              teamSlug: norm.teamSlug,
              timeText: norm.timeText,
              gapSeconds: computeGapSeconds(
                norm.rank,
                norm.timeSeconds,
                leaderSec
              ),
              points: norm.points,
              source: "domestique",
            })
            .run();
          resultsCount++;
        }
      }

      // 2. Insert edition-level classifications (GC, Points, KOM, Youth, Team)
      const classBuckets: Array<{
        cls: ClassificationType;
        rows: DomRankingRow[] | undefined;
      }> = [
        { cls: "gc", rows: editionData?.gcRanking },
        { cls: "points", rows: editionData?.pointsRanking },
        { cls: "kom", rows: editionData?.mountainRanking },
        { cls: "youth", rows: editionData?.youthRanking },
        { cls: "team", rows: editionData?.teamRanking },
      ];

      for (const bucket of classBuckets) {
        if (!Array.isArray(bucket.rows) || bucket.rows.length === 0) continue;
        // Skip duplicating GC as separate table on one-day races if already stored as 'result'
        if (!isStageRace && bucket.cls === "gc" && resultsCount > 0) continue;

        const leaderSec = parseNumberOrNull(bucket.rows[0]?.time);
        const isTeamCls = bucket.cls === "team";
        for (const rawRow of bucket.rows.slice(0, 120)) {
          const norm = normalizeDomResultRow(rawRow, isTeamCls);
          if (!norm) continue;
          const riderId = isTeamCls ? null : ensureRider(norm, gender);
          tx.insert(raceResults)
            .values({
              raceId: raceRow.id,
              stageId: null,
              classification: bucket.cls,
              rank: norm.rank,
              rankLabel: norm.rankLabel,
              riderId,
              riderName: norm.riderName,
              riderSlug: bucket.cls === "team" ? toSlug(norm.riderName) : norm.riderSlug,
              riderNationality: norm.riderNationality,
              teamName: bucket.cls === "team" ? norm.riderName : norm.teamName,
              teamSlug: bucket.cls === "team" ? toSlug(norm.riderName) : norm.teamSlug,
              timeText: norm.timeText,
              gapSeconds:
                bucket.cls === "gc" || bucket.cls === "youth" || bucket.cls === "team"
                  ? computeGapSeconds(norm.rank, norm.timeSeconds, leaderSec)
                  : null,
              points: norm.points,
              source: "domestique",
            })
            .run();
          resultsCount++;
        }
      }

      // 3. Startlist entries
      const startListTeams = Array.isArray(editionData?.startList)
        ? editionData.startList
        : [];
      if (startListTeams.length > 0) {
        tx.delete(startlistEntries)
          .where(eq(startlistEntries.raceId, raceRow.id))
          .run();

        for (const teamBlock of startListTeams) {
          const tName = teamBlock.name?.trim() || teamBlock.title?.trim() || null;
          const tSlug = tName ? toSlug(tName) : null;
          for (const rawRider of teamBlock.riders ?? []) {
            const norm = normalizeDomResultRow(rawRider);
            if (!norm) continue;
            const riderId = ensureRider(norm, gender);
            const riderInDb = riderId
              ? tx
                  .select({ uciRoadRank: riders.uciRoadRank })
                  .from(riders)
                  .where(eq(riders.id, riderId))
                  .get()
              : undefined;
            const uciRank = riderInDb?.uciRoadRank ?? null;
            const favoriteStars =
              uciRank !== null && uciRank <= 5
                ? 5
                : uciRank !== null && uciRank <= 15
                  ? 4
                  : uciRank !== null && uciRank <= 35
                    ? 3
                    : uciRank !== null && uciRank <= 70
                      ? 2
                      : uciRank !== null && uciRank <= 120
                        ? 1
                        : 0;

            tx.insert(startlistEntries)
              .values({
                raceId: raceRow.id,
                riderId,
                riderName: norm.riderName,
                riderSlug: norm.riderSlug,
                riderNationality: norm.riderNationality,
                teamName: tName ?? norm.teamName,
                teamSlug: tSlug ?? norm.teamSlug,
                bibNumber:
                  rawRider.startNumber !== undefined &&
                  rawRider.startNumber !== null
                    ? String(rawRider.startNumber)
                    : null,
                isFavorite: favoriteStars >= 3 ? 1 : 0,
                favoriteStars,
                status:
                  rawRider.stillInTheRace === false ? "dnf" : "confirmed",
                source: "domestique",
              })
              .run();
            startlistCount++;
          }
        }
      }

      // 4. Update race summary fields & detailsHydratedAt
      const topOverallRaw =
        editionData?.gcRanking?.[0] ?? stageList[0]?.riderRanking?.[0];
      const topOverall = topOverallRaw
        ? normalizeDomResultRow(topOverallRaw)
        : null;
      const secondRaw =
        editionData?.gcRanking?.[1] ?? stageList[0]?.riderRanking?.[1];
      const thirdRaw =
        editionData?.gcRanking?.[2] ?? stageList[0]?.riderRanking?.[2];

      const mergedUrls: SourceUrlsMap = {
        ...sourceUrls,
        domestique: finalUrl,
        ...(eventData?.raceId ? { fcRaceId: String(eventData.raceId) } : {}),
      };

      const firstProfile =
        stageList.length === 1
          ? normalizeProfileType(stageList[0].type, "road")
          : raceRow.profileType;

      const now = new Date().toISOString();
      tx.update(races)
        .set({
          isStageRace,
          stageCount: Math.max(1, stageList.length),
          distanceKm: totalDistance ?? raceRow.distanceKm,
          elevationM: totalElevation ?? raceRow.elevationM,
          profileType: firstProfile,
          winnerName: topOverall?.riderName || raceRow.winnerName,
          winnerSlug: topOverall?.riderSlug || raceRow.winnerSlug,
          winnerNationality:
            topOverall?.riderNationality || raceRow.winnerNationality,
          winnerTeam: topOverall?.teamName || raceRow.winnerTeam,
          sourceUrlsJson: JSON.stringify(mergedUrls),
          detailsHydratedAt: now,
          updatedAt: now,
        })
        .where(eq(races.id, raceRow.id))
        .run();

      if (topOverall && (editionData?.state === "finished" || raceRow.status === "finished")) {
        upsertRaceHistoryEntry(
          {
            seriesSlug: raceRow.seriesSlug,
            year: raceRow.season,
            raceName: raceRow.name,
            winnerName: topOverall.riderName,
            winnerSlug: topOverall.riderSlug,
            winnerNationality: topOverall.riderNationality,
            winnerTeam: topOverall.teamName,
            secondName: secondRaw
              ? normalizeDomResultRow(secondRaw)?.riderName ?? null
              : null,
            thirdName: thirdRaw
              ? normalizeDomResultRow(thirdRaw)?.riderName ?? null
              : null,
            source: "domestique",
          },
          database
        );
      }
    });

    // Also backfill raceHistory from other seasons of the same seriesSlug already in SQLite
    const siblingEditions = database
      .select()
      .from(races)
      .where(eq(races.seriesSlug, raceRow.seriesSlug))
      .orderBy(desc(races.season))
      .all();

    for (const sib of siblingEditions) {
      if (sib.winnerName) {
        upsertRaceHistoryEntry(
          {
            seriesSlug: raceRow.seriesSlug,
            year: sib.season,
            raceName: sib.name,
            winnerName: sib.winnerName,
            winnerSlug: sib.winnerSlug,
            winnerNationality: sib.winnerNationality,
            winnerTeam: sib.winnerTeam,
            source: "domestique",
          },
          database
        );
      }
    }

    return {
      hydrated: true,
      stagesCount,
      resultsCount,
      startlistCount,
    };
  } catch (error) {
    return {
      hydrated: false,
      stagesCount: 0,
      resultsCount: 0,
      startlistCount: 0,
      error: error instanceof Error ? error.message : String(error),
    };
  }
}

// ---------------------------------------------------------------------------
// 5. On-Demand Deep Hydrator: Road Rider Profile
// ---------------------------------------------------------------------------

export async function hydrateDomestiqueRider(
  riderRow: RiderRow,
  database: AppDatabase = getDb()
): Promise<{ hydrated: boolean; resultsLinked: number; error?: string }> {
  const sourceUrls = safeJsonParse<SourceUrlsMap>(riderRow.sourceUrlsJson, {});
  const targetUrl =
    sourceUrls.domestique || `${DOMESTIQUE_BASE}/en/riders/${riderRow.slug}/`;

  try {
    const { text: html, finalUrl } = await fetchText(targetUrl, {
      minDelayMs: 350,
    });
    const data = extractJsVarJson<DomRiderData>(html, "rider_data");
    if (!data) {
      return {
        hydrated: false,
        resultsLinked: 0,
        error: `var rider_data not found at ${finalUrl}`,
      };
    }

    const gender = mapDomGender(data.gender);
    const nationality = resolveCountryCode(
      data.country?.short ?? data.country?.full
    );
    const fcRiderId = extractFcRiderIdFromImage(data.image);

    let teamId = riderRow.teamId;
    const teamName =
      data.team?.title?.trim() || data.team?.name?.trim() || riderRow.teamName;
    if (teamName) {
      const tRes = upsertTeamNormalized(
        {
          name: teamName,
          code: data.team?.uciCode?.trim() || null,
          category: data.team?.division?.short || null,
          discipline: "road",
          gender,
          sourceKey: "domestique",
        },
        database
      );
      teamId = tRes.team.id;
    }

    const palmares: PalmaresItem[] = (data.highlights ?? [])
      .filter((h) => Boolean(h.title))
      .slice(0, 30)
      .map((h) => {
        const editions = Array.isArray(h.editions) ? h.editions : [];
        const latestEd = editions[editions.length - 1];
        const parsedYear = latestEd
          ? Number(
              latestEd.replace(/^'/, "").length === 2
                ? `20${latestEd.replace(/^'/, "")}`
                : latestEd
            )
          : null;
        return {
          year: Number.isFinite(parsedYear) ? parsedYear : null,
          raceName: h.title!.trim(),
          result:
            h.position !== undefined && h.position !== null
              ? `${h.position}${editions.length > 1 ? ` (${editions.join(", ")})` : ""}`
              : null,
          count: editions.length > 1 ? editions.length : 1,
          discipline: "road",
        };
      });

    const upcomingProgram: UpcomingProgramItem[] = (data.raceProgram ?? [])
      .filter((p) => Boolean(p.title))
      .slice(0, 25)
      .map((p) => ({
        raceName: p.title!.trim(),
        raceSlug: null,
        startDate: p.dateStart?.slice(0, 10) ?? p.date?.[0]?.slice(0, 10) ?? null,
        endDate:
          p.dateEnd?.slice(0, 10) ??
          p.date?.[p.date.length - 1]?.slice(0, 10) ??
          null,
        uciClass: p.category?.trim() || null,
        countryCode: resolveCountryCode(p.country?.short ?? p.country?.full),
        discipline: "road",
      }));

    const mergedUrls: SourceUrlsMap = {
      ...sourceUrls,
      domestique: finalUrl,
      ...(fcRiderId ? { fcRiderId } : {}),
    };

    const now = new Date().toISOString();
    database
      .update(riders)
      .set({
        firstName: data.firstName?.trim() || riderRow.firstName,
        lastName: data.lastName?.trim() || riderRow.lastName,
        nationality: nationality || riderRow.nationality,
        gender,
        birthDate: data.dateOfBirth?.slice(0, 10) || riderRow.birthDate,
        birthPlace: data.birthPlace?.trim() || riderRow.birthPlace,
        heightCm: data.height ?? riderRow.heightCm,
        weightKg: data.weight ?? riderRow.weightKg,
        teamId,
        teamName,
        uciRoadRank: data.uciRanking ?? riderRow.uciRoadRank,
        careerWins:
          data.uciWins !== null && data.uciWins !== undefined
            ? Math.max(riderRow.careerWins ?? 0, data.uciWins)
            : riderRow.careerWins,
        palmaresJson:
          palmares.length > 0 ? JSON.stringify(palmares) : riderRow.palmaresJson,
        upcomingProgramJson:
          upcomingProgram.length > 0
            ? JSON.stringify(upcomingProgram)
            : riderRow.upcomingProgramJson,
        sourceUrlsJson: JSON.stringify(mergedUrls),
        detailsHydratedAt: now,
        updatedAt: now,
      })
      .where(eq(riders.id, riderRow.id))
      .run();

    // Link recent multi-year results into raceResults (last 3 seasons)
    let resultsLinked = 0;
    const resultsDict = data.results && typeof data.results === "object" ? data.results : {};
    const recentSeasons = Object.keys(resultsDict)
      .sort((a, b) => Number(b) - Number(a))
      .slice(0, 3);

    for (const seasonKey of recentSeasons) {
      const seasonYear = Number(seasonKey);
      const seasonItems = Array.isArray(resultsDict[seasonKey])
        ? resultsDict[seasonKey]
        : [];
      for (const entry of seasonItems) {
        const ov = entry.overall;
        if (!ov?.title || !ov.date?.[0]) continue;
        const startDate = ov.date[0].slice(0, 10);
        const endDate = ov.date[ov.date.length - 1]?.slice(0, 10) ?? startDate;
        if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate)) continue;

        const { race } = upsertRaceNormalized(
          {
            name: ov.title.trim(),
            season: Number.isFinite(seasonYear) ? seasonYear : Number(startDate.slice(0, 4)),
            discipline: "road",
            gender: mapDomGender(ov.gender ?? data.gender),
            uciClass: ov.category?.trim() || null,
            countryCode: resolveCountryCode(ov.country?.short ?? ov.country?.full),
            startDate,
            endDate,
            sourceKey: "domestique",
            sourceUrl: resolveUrl(ov.url, DOMESTIQUE_BASE),
            extraSourceUrls: ov.raceId ? { fcRaceId: String(ov.raceId) } : undefined,
          },
          database
        );

        const rankStr =
          ov.ranking !== undefined && ov.ranking !== null
            ? String(ov.ranking).trim()
            : "";
        if (!rankStr) continue;
        const numericRank = /^\d+$/.test(rankStr) ? Number(rankStr) : null;

        const existingRes = database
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

        if (!existingRes) {
          database
            .insert(raceResults)
            .values({
              raceId: race.id,
              stageId: null,
              classification: race.isStageRace ? "gc" : "result",
              rank: numericRank,
              rankLabel: rankStr,
              riderId: riderRow.id,
              riderName: riderRow.fullName,
              riderSlug: riderRow.slug,
              riderNationality: nationality || riderRow.nationality,
              teamName,
              teamSlug: teamName ? toSlug(teamName) : null,
              source: "domestique",
            })
            .run();
          resultsLinked++;
        }
      }
    }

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
// Exported Domestique Source Adapter
// ---------------------------------------------------------------------------

export const domestiqueAdapter: SourceAdapter = {
  key: "domestique",
  name: "Domestique Cycling",
  description:
    "Comprehensive Road calendars (2025–2027), How-to-Watch TV broadcast guides, Liveblogs, and on-demand stage/rider deep hydration.",
  supportedScopes: [
    "full",
    "calendar",
    "results",
    "tv",
    "live",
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

    const shouldCal =
      scope === "full" || scope === "calendar" || scope === "results";
    const shouldTv = scope === "full" || scope === "tv";
    const shouldLive = scope === "full" || scope === "live";

    if (shouldCal) {
      const cal = await syncDomestiqueCalendars(database);
      totalProcessed += cal.processed;
      totalUpserted += cal.upserted;
      errors.push(...cal.errors);
      details.calendar = {
        processed: cal.processed,
        upserted: cal.upserted,
        errors: cal.errors.length,
      };
    }

    if (shouldTv) {
      const tv = await syncDomestiqueHowToWatch(database);
      totalProcessed += tv.processed;
      totalUpserted += tv.upserted;
      errors.push(...tv.errors);
      details.tv = {
        processed: tv.processed,
        upserted: tv.upserted,
        errors: tv.errors.length,
      };
    }

    if (shouldLive) {
      const live = await syncDomestiqueLiveblogs(database);
      totalProcessed += live.processed;
      totalUpserted += live.upserted;
      errors.push(...live.errors);
      details.live = {
        processed: live.processed,
        upserted: live.upserted,
        errors: live.errors.length,
      };
    }

    const status =
      errors.length === 0
        ? "success"
        : totalUpserted > 0
          ? "partial"
          : "error";

    return {
      sourceKey: "domestique",
      scope,
      status,
      recordsProcessed: totalProcessed,
      recordsUpserted: totalUpserted,
      errorMessage: errors.length > 0 ? errors.slice(0, 5).join("; ") : null,
      details,
    };
  },
};
