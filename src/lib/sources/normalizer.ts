import { and, eq, gte, isNull, lte, or } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import {
  liveEvents,
  raceHistory,
  races,
  riders,
  teams,
  tvBroadcasts,
  type RaceRow,
  type RiderRow,
  type TeamRow,
} from "@/db/schema";
import {
  addDaysIso,
  COUNTRIES,
  getCountryName,
  getTodayIso,
  normalizeCountryCode,
  safeJsonParse,
  toSlug,
} from "@/lib/format";
import type {
  AgeCategory,
  Discipline,
  Gender,
  LiveEventStatus,
  LiveUpdateItem,
  PalmaresItem,
  PodiumEntry,
  ProfilePoint,
  ProfileType,
  RaceStatus,
  SourceUrlsMap,
  TrackerLink,
  TvAccessType,
  UpcomingProgramItem,
} from "@/lib/types";

// ---------------------------------------------------------------------------
// Date, ASP.NET Date, Timezone & Number Parsers
// ---------------------------------------------------------------------------

/**
 * Parses ASP.NET JSON dates like "/Date(1792274400000)/" or "/Date(1792274400000+0200)/".
 * Treats .NET DateTime.MinValue sentinel (-62135596800000) as null.
 */
export function parseAspNetDate(raw: string | null | undefined): string | null {
  if (!raw || typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}/.test(trimmed)) {
    return trimmed.slice(0, 10);
  }
  const match = /^\/Date\((-?\d+)(?:[+-]\d{4})?\)\/$/.exec(trimmed);
  if (!match) return null;
  const ms = Number(match[1]);
  if (!Number.isFinite(ms) || ms <= -62135596800000 || ms < -2208988800000) {
    return null;
  }
  const dt = new Date(ms);
  if (Number.isNaN(dt.getTime())) return null;
  return dt.toISOString().slice(0, 10);
}

/**
 * Converts a local date ("YYYY-MM-DD") + local clock time ("HH:MM") in an IANA
 * timezone (e.g. "Europe/Brussels", "Europe/Berlin") into a UTC ISO-8601 string.
 */
export function localDateTimeToUtcIso(
  dateIso: string,
  timeHHMM: string,
  timeZone: string = "Europe/Berlin"
): string | null {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIso.trim());
  const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(timeHHMM.trim());
  if (!dateMatch || !timeMatch) return null;

  const year = Number(dateMatch[1]);
  const month = Number(dateMatch[2]);
  const day = Number(dateMatch[3]);
  const hour = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  const second = timeMatch[3] ? Number(timeMatch[3]) : 0;

  if (
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31 ||
    hour < 0 ||
    hour > 23 ||
    minute < 0 ||
    minute > 59
  ) {
    return null;
  }

  const targetWallMs = Date.UTC(year, month - 1, day, hour, minute, second);

  const tzOffsetMs = (utcMs: number): number => {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hourCycle: "h23",
    }).formatToParts(new Date(utcMs));

    const get = (type: string): number =>
      Number(parts.find((p) => p.type === type)?.value ?? "0");

    const asUtc = Date.UTC(
      get("year"),
      get("month") - 1,
      get("day"),
      get("hour") === 24 ? 0 : get("hour"),
      get("minute"),
      get("second")
    );
    return asUtc - utcMs;
  };

  try {
    const firstOffset = tzOffsetMs(targetWallMs);
    const firstGuess = targetWallMs - firstOffset;
    const refinedOffset = tzOffsetMs(firstGuess);
    const finalUtc = targetWallMs - refinedOffset;
    return new Date(finalUtc).toISOString();
  } catch {
    return null;
  }
}

/**
 * Parses integers formatted with European dot thousands separators (e.g. "29.446" -> 29446).
 */
export function parseEuropeanInt(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? Math.round(raw) : null;
  }
  if (!raw) return null;
  const cleaned = raw.trim().replace(/\./g, "").replace(/,/g, "").replace(/\s+/g, "");
  if (!/^-?\d+$/.test(cleaned)) return null;
  const parsed = Number.parseInt(cleaned, 10);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parses floats formatted with German decimal commas (e.g. "144,0 km" -> 144.0).
 */
export function parseGermanFloat(raw: string | number | null | undefined): number | null {
  if (typeof raw === "number") {
    return Number.isFinite(raw) ? raw : null;
  }
  if (!raw) return null;
  const match = /-?\d+(?:[.,]\d+)?/.exec(raw.replace(/\s+/g, ""));
  if (!match) return null;
  const normalized = match[0].replace(",", ".");
  const parsed = Number.parseFloat(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

/**
 * Parses English/German long dates like "27 December 2026" or "19 January 1995" -> "YYYY-MM-DD".
 */
const MONTH_NAME_MAP: Record<string, number> = {
  jan: 1,
  january: 1,
  januar: 1,
  feb: 2,
  february: 2,
  februar: 2,
  mar: 3,
  march: 3,
  maerz: 3,
  märz: 3,
  apr: 4,
  april: 4,
  may: 5,
  mai: 5,
  jun: 6,
  june: 6,
  juni: 6,
  jul: 7,
  july: 7,
  juli: 7,
  aug: 8,
  august: 8,
  sep: 9,
  sept: 9,
  september: 9,
  oct: 10,
  october: 10,
  okt: 10,
  oktober: 10,
  nov: 11,
  november: 11,
  dec: 12,
  december: 12,
  dez: 12,
  dezember: 12,
};

export function parseHumanDateToIso(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) return trimmed;

  // DD-MM-YYYY or DD.MM.YYYY
  const dmy = /^(\d{1,2})[.-](\d{1,2})[.-](\d{4})$/.exec(trimmed);
  if (dmy) {
    const d = Number(dmy[1]);
    const m = Number(dmy[2]);
    const y = Number(dmy[3]);
    if (m >= 1 && m <= 12 && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  // "27 Dec 2026" or "19 January 1995"
  const textMatch = /(\d{1,2})\s+([A-Za-zÄÖÜäöüß]+)\.?\s+(\d{4})/.exec(trimmed);
  if (textMatch) {
    const d = Number(textMatch[1]);
    const monthKey = textMatch[2].toLowerCase();
    const m = MONTH_NAME_MAP[monthKey];
    const y = Number(textMatch[3]);
    if (m && d >= 1 && d <= 31) {
      return `${y}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
    }
  }

  return null;
}

export function diffDaysIso(aIso: string, bIso: string): number {
  const a = Date.parse(`${aIso.slice(0, 10)}T00:00:00Z`);
  const b = Date.parse(`${bIso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b)) return 9999;
  return Math.round((a - b) / 86_400_000);
}

// ---------------------------------------------------------------------------
// Country & Region Normalization
// ---------------------------------------------------------------------------

const COUNTRY_NAME_TO_ISO2: Record<string, string> = (() => {
  const map: Record<string, string> = {};
  for (const info of Object.values(COUNTRIES)) {
    map[info.nameEn.toLowerCase()] = info.code;
    map[info.nameDe.toLowerCase()] = info.code;
    if (info.iocCode) {
      map[info.iocCode.toLowerCase()] = info.code;
    }
  }
  const aliases: Record<string, string> = {
    uk: "GB",
    "united kingdom": "GB",
    britain: "GB",
    "great britain": "GB",
    england: "GB",
    scotland: "GB",
    wales: "GB",
    usa: "US",
    "u.s.": "US",
    "u.s.a.": "US",
    "united states": "US",
    "united states of america": "US",
    america: "US",
    "the netherlands": "NL",
    holland: "NL",
    "czech republic": "CZ",
    czechia: "CZ",
    tschechien: "CZ",
    "slovak republic": "SK",
    "republic of ireland": "IE",
    uae: "AE",
    "united arab emirates": "AE",
    "south korea": "KR",
    "korea republic": "KR",
    "hong kong": "HK",
    "chinese taipei": "TW",
    europe: "EU",
    "rest of europe": "EU",
    "pan-europe": "EU",
    "continental europe": "EU",
    "mainland europe": "EU",
    worldwide: "INT",
    global: "INT",
    international: "INT",
    "rest of the world": "INT",
    "rest of world": "INT",
    everywhere: "INT",
    belgie: "BE",
    belgique: "BE",
    belgien: "BE",
    deutschland: "DE",
    oesterreich: "AT",
    österreich: "AT",
    schweiz: "CH",
    suisse: "CH",
    svizzera: "CH",
    frankreich: "FR",
    italien: "IT",
    spanien: "ES",
    españa: "ES",
    nederland: "NL",
    danmark: "DK",
    norge: "NO",
    sverige: "SE",
    polska: "PL",
    slovenija: "SI",
    hrvatska: "HR",
    luxembourg: "LU",
  };
  return { ...map, ...aliases };
})();

export function isValidCountryCode(code: string | null | undefined): boolean {
  if (!code) return false;
  const trimmed = code.trim().toUpperCase();
  return /^[A-Z]{2}$/.test(trimmed) || trimmed === "INT";
}

export function resolveCountryCode(
  codeOrName: string | null | undefined
): string | null {
  if (!codeOrName) return null;
  const cleaned = codeOrName.trim();
  if (!cleaned) return null;
  // Reject numeric strings (e.g. stage numbers "10".."21") or punctuation-only values
  if (/^\d+$/.test(cleaned) || !/[A-Za-z]/.test(cleaned)) return null;

  const lower = cleaned.toLowerCase();
  if (COUNTRY_NAME_TO_ISO2[lower]) {
    return COUNTRY_NAME_TO_ISO2[lower];
  }

  const normalized = normalizeCountryCode(cleaned);
  if (normalized && /^[A-Z]{2}$/.test(normalized)) {
    return normalized;
  }
  if (normalized === "INT" || normalized === "EU") {
    return normalized;
  }
  return null;
}

/**
 * Expands a How-to-Watch region label (e.g. "UK & Ireland", "Germany / Austria / Switzerland",
 * "United Kingdom", "Europe", "Worldwide") into canonical ISO-2 / EU / INT entries.
 * Returns [] for non-geographic strings (like stage numbers, dates, or editorial prose).
 */
export function parseRegionToCountryCodes(
  regionRaw: string
): Array<{ code: string; name: string }> {
  const cleaned = regionRaw.trim();
  if (!cleaned) return [];
  // Reject purely numeric values (stage numbers), dates, or non-geographic rows
  if (
    /^\d+$/.test(cleaned) ||
    /^stage\s+\d+/i.test(cleaned) ||
    /^\d{1,2}[./-]\d{1,2}/.test(cleaned) ||
    !/[A-Za-z]/.test(cleaned)
  ) {
    return [];
  }

  const lower = cleaned.toLowerCase();

  if (lower.includes("dach")) {
    return [
      { code: "DE", name: getCountryName("DE", "en") },
      { code: "AT", name: getCountryName("AT", "en") },
      { code: "CH", name: getCountryName("CH", "en") },
    ];
  }

  if (lower.includes("benelux")) {
    return [
      { code: "BE", name: getCountryName("BE", "en") },
      { code: "NL", name: getCountryName("NL", "en") },
      { code: "LU", name: getCountryName("LU", "en") },
    ];
  }

  if (lower.includes("north america")) {
    return [
      { code: "US", name: getCountryName("US", "en") },
      { code: "CA", name: getCountryName("CA", "en") },
    ];
  }

  if (lower.includes("latin america") || lower.includes("south america")) {
    return [{ code: "INT", name: "International" }];
  }

  // Split compound regions like "UK & Ireland", "Germany, Austria, Switzerland"
  const parts = cleaned
    .split(/\s*(?:\/|&|,|\band\b|\bund\b)\s*/i)
    .map((p) => p.replace(/\(.*?\)/g, "").trim())
    .filter(Boolean);

  const seen = new Set<string>();
  const out: Array<{ code: string; name: string }> = [];

  for (const part of parts) {
    const code = resolveCountryCode(part);
    if (code && !seen.has(code)) {
      seen.add(code);
      out.push({
        code,
        name: getCountryName(code, "en") || part,
      });
    }
  }

  if (out.length === 0) {
    const whole = resolveCountryCode(cleaned);
    if (whole) {
      out.push({ code: whole, name: getCountryName(whole, "en") || cleaned });
    } else if (/europe/i.test(cleaned)) {
      out.push({ code: "EU", name: "Europe" });
    } else if (
      /\b(world|worldwide|global|international|rest\s+of|everywhere|other\s+countries|asia|africa|middle\s+east)\b/i.test(
        cleaned
      )
    ) {
      out.push({ code: "INT", name: cleaned });
    }
  }

  return out;
}

// ---------------------------------------------------------------------------
// Rider Name Normalization ("SURNAME Firstname" <-> "Firstname Lastname")
// ---------------------------------------------------------------------------

const SURNAME_LOWERCASE_PARTICLES = new Set([
  "van",
  "von",
  "der",
  "den",
  "de",
  "del",
  "della",
  "di",
  "da",
  "du",
  "des",
  "la",
  "le",
  "ten",
  "ter",
  "op",
  "el",
  "al",
]);

function isAllCapsWord(word: string): boolean {
  const letters = word.replace(/[^A-Za-zÀ-ÖØ-öø-ÿĀ-ž]/g, "");
  if (letters.length === 0) return false;
  return letters === letters.toUpperCase() && letters !== letters.toLowerCase();
}

function titleCaseToken(word: string, isFirstSurnameWord: boolean): string {
  const lower = word.toLowerCase();
  if (!isFirstSurnameWord && SURNAME_LOWERCASE_PARTICLES.has(lower)) {
    return lower;
  }
  // Handle hyphenated and apostrophe names: O'Connor, Jean-Luc
  return lower.replace(/(^|[-'’])(\p{L})/gu, (_m, sep: string, ch: string) => {
    return `${sep}${ch.toUpperCase()}`;
  });
}

export interface NormalizedRiderName {
  fullName: string;
  firstName: string | null;
  lastName: string | null;
  slug: string;
}

/**
 * Normalizes cycling rider names across sources:
 * - "POGAČAR Tadej" -> { firstName: "Tadej", lastName: "Pogačar", fullName: "Tadej Pogačar", slug: "tadej-pogacar" }
 * - "VAN DER POEL Mathieu" -> { firstName: "Mathieu", lastName: "van der Poel", fullName: "Mathieu van der Poel", slug: "mathieu-van-der-poel" }
 * - "Demi Vollering" -> { firstName: "Demi", lastName: "Vollering", fullName: "Demi Vollering", slug: "demi-vollering" }
 */
export function normalizeRiderName(
  rawName: string,
  explicitFirstName?: string | null,
  explicitLastName?: string | null
): NormalizedRiderName {
  if (explicitFirstName?.trim() && explicitLastName?.trim()) {
    const first = explicitFirstName.trim();
    const last = explicitLastName.trim();
    const full = `${first} ${last}`.replace(/\s+/g, " ").trim();
    return {
      fullName: full,
      firstName: first,
      lastName: last,
      slug: toSlug(full),
    };
  }

  const cleaned = rawName.replace(/\s+/g, " ").trim();
  if (!cleaned) {
    return { fullName: "", firstName: null, lastName: null, slug: "" };
  }

  const tokens = cleaned.split(" ");
  if (tokens.length >= 2 && isAllCapsWord(tokens[0])) {
    let splitIdx = 0;
    while (splitIdx < tokens.length && isAllCapsWord(tokens[splitIdx])) {
      splitIdx++;
    }
    if (splitIdx > 0 && splitIdx < tokens.length) {
      const surnameTokens = tokens.slice(0, splitIdx);
      const givenTokens = tokens.slice(splitIdx);

      // Keep leading particle lowercase if multi-token Dutch/Belgian/French surname like "van der Poel"
      const formattedSurname = surnameTokens
        .map((tok, i) => {
          const lower = tok.toLowerCase();
          if (
            surnameTokens.length > 1 &&
            i < surnameTokens.length - 1 &&
            SURNAME_LOWERCASE_PARTICLES.has(lower)
          ) {
            return lower;
          }
          return titleCaseToken(tok, i === 0);
        })
        .join(" ");

      const firstName = givenTokens.join(" ");
      const fullName = `${firstName} ${formattedSurname}`.trim();
      return {
        fullName,
        firstName,
        lastName: formattedSurname,
        slug: toSlug(fullName),
      };
    }
  }

  if (tokens.length >= 2) {
    const firstName = tokens[0];
    const lastName = tokens.slice(1).join(" ");
    return {
      fullName: cleaned,
      firstName,
      lastName,
      slug: toSlug(cleaned),
    };
  }

  return {
    fullName: cleaned,
    firstName: cleaned,
    lastName: null,
    slug: toSlug(cleaned),
  };
}

// ---------------------------------------------------------------------------
// Profile Type Normalizer & Synthetic Terrain Curve Generator
// ---------------------------------------------------------------------------

export function normalizeProfileType(
  raw: string | null | undefined,
  discipline: Discipline = "road"
): ProfileType {
  if (discipline === "cyclocross") return "cx";
  if (!raw) return "unknown";
  const lower = raw.trim().toLowerCase();
  if (!lower || lower === "unknown") return "unknown";
  if (lower.includes("ttt") || lower.includes("team time")) return "ttt";
  if (lower.includes("itt") || lower.includes("time trial") || lower === "tt") {
    return "itt";
  }
  if (lower.includes("cobble") || lower.includes("pav")) return "cobbles";
  if (lower.includes("gravel") || lower.includes("sterrato")) return "gravel";
  if (lower.includes("cx") || lower.includes("cross")) return "cx";
  if (lower.includes("mountain") || lower.includes("summit") || lower.includes("berg")) {
    return "mountain";
  }
  if (
    lower.includes("hill") ||
    lower.includes("punch") ||
    lower.includes("medium") ||
    lower.includes("hügel")
  ) {
    return "hilly";
  }
  if (lower.includes("flat") || lower.includes("sprint") || lower.includes("flach")) {
    return "flat";
  }
  if (lower.includes("circuit") || lower.includes("mixed")) return "circuit";
  return "unknown";
}

/**
 * Generates a realistic deterministic elevation profile curve for SVG rendering
 * whenever raw GPX points aren't available from an upstream source.
 */
export function generateDefaultProfilePoints(
  profileType: string | null | undefined,
  distanceKm: number | null | undefined,
  elevationM: number | null | undefined
): ProfilePoint[] {
  const type = normalizeProfileType(profileType);
  const dist =
    distanceKm && Number.isFinite(distanceKm) && distanceKm > 0
      ? distanceKm
      : type === "cx"
        ? 24
        : type === "itt"
          ? 28
          : type === "ttt"
            ? 32
            : 165;

  const totalElev =
    elevationM && Number.isFinite(elevationM) && elevationM > 0
      ? elevationM
      : type === "mountain"
        ? 3800
        : type === "hilly"
          ? 2200
          : type === "cobbles"
            ? 1400
            : type === "gravel"
              ? 2400
              : type === "cx"
                ? 320
                : type === "itt" || type === "ttt"
                  ? 260
                  : 850;

  // Normalized shape templates (values 0..1)
  const templates: Record<ProfileType, number[]> = {
    flat: [0.12, 0.14, 0.16, 0.22, 0.18, 0.15, 0.25, 0.2, 0.14, 0.18, 0.22, 0.16, 0.13, 0.15, 0.12, 0.11],
    hilly: [0.15, 0.22, 0.45, 0.28, 0.55, 0.35, 0.65, 0.42, 0.72, 0.38, 0.8, 0.48, 0.88, 0.52, 0.78, 0.62],
    mountain: [0.12, 0.18, 0.28, 0.62, 0.26, 0.34, 0.78, 0.32, 0.4, 0.85, 0.38, 0.46, 0.72, 0.88, 0.96, 1.0],
    itt: [0.18, 0.24, 0.32, 0.28, 0.22, 0.35, 0.42, 0.3, 0.24, 0.28, 0.36, 0.25, 0.2],
    ttt: [0.15, 0.18, 0.22, 0.2, 0.26, 0.24, 0.19, 0.23, 0.21, 0.18, 0.16],
    cobbles: [0.14, 0.18, 0.35, 0.22, 0.48, 0.25, 0.58, 0.3, 0.66, 0.28, 0.74, 0.34, 0.62, 0.26, 0.42, 0.2],
    gravel: [0.18, 0.32, 0.54, 0.3, 0.68, 0.4, 0.76, 0.36, 0.82, 0.46, 0.72, 0.5, 0.88, 0.58, 0.94],
    cx: [0.2, 0.65, 0.25, 0.8, 0.3, 0.7, 0.22, 0.85, 0.28, 0.75, 0.24, 0.82, 0.3, 0.68, 0.25],
    circuit: [0.2, 0.36, 0.52, 0.24, 0.4, 0.56, 0.26, 0.42, 0.58, 0.28, 0.44, 0.6, 0.3],
    unknown: [0.15, 0.22, 0.3, 0.24, 0.38, 0.32, 0.42, 0.28, 0.35, 0.46, 0.32, 0.25, 0.2],
  };

  const shape = templates[type] ?? templates.unknown;
  const maxPeak = Math.min(2650, Math.max(90, Math.round(totalElev * 0.48)));
  const baseAlt = type === "mountain" ? 280 : type === "cx" ? 35 : 80;

  return shape.map((ratio, idx) => {
    const km = Number(((dist * idx) / (shape.length - 1)).toFixed(1));
    const elev = Math.round(baseAlt + ratio * maxPeak);
    const point: ProfilePoint = { km, elevationM: elev };
    if (idx === 0) point.label = "Start";
    if (idx === shape.length - 1) point.label = "Finish";
    return point;
  });
}

// ---------------------------------------------------------------------------
// Broadcaster Metadata Normalizer
// ---------------------------------------------------------------------------

export interface BroadcasterMeta {
  canonicalName: string;
  accessType: TvAccessType;
  defaultCountries: string[];
  streamUrl: string | null;
}

interface BroadcasterRule {
  match: RegExp;
  canonicalName: string;
  accessType: TvAccessType;
  defaultCountries: string[];
  streamUrl: string | null;
}

const BROADCASTER_RULES: readonly BroadcasterRule[] = [
  {
    match: /^eurosport\s*1\b/i,
    canonicalName: "Eurosport 1",
    accessType: "free",
    defaultCountries: ["DE", "AT", "CH", "EU"],
    streamUrl: "https://www.eurosport.de/",
  },
  {
    match: /^eurosport\s*2\b/i,
    canonicalName: "Eurosport 2",
    accessType: "pay",
    defaultCountries: ["DE", "AT", "CH", "EU"],
    streamUrl: "https://www.eurosport.de/",
  },
  {
    match: /eurosport/i,
    canonicalName: "Eurosport",
    accessType: "pay",
    defaultCountries: ["DE", "AT", "CH", "EU"],
    streamUrl: "https://www.eurosport.com/",
  },
  {
    match: /hbo[\s.]*max.*discovery|discovery.*hbo[\s.]*max/i,
    canonicalName: "HBO Max / discovery+",
    accessType: "stream",
    defaultCountries: ["DE", "AT", "CH", "NL", "EU"],
    streamUrl: "https://www.discoveryplus.com/",
  },
  {
    match: /discovery\s*\+|discoveryplus/i,
    canonicalName: "discovery+",
    accessType: "stream",
    defaultCountries: ["DE", "AT", "CH", "GB", "EU"],
    streamUrl: "https://www.discoveryplus.com/",
  },
  {
    match: /\bhbo\s*max\b|^max$/i,
    canonicalName: "HBO Max",
    accessType: "stream",
    defaultCountries: ["EU", "US"],
    streamUrl: "https://www.max.com/",
  },
  {
    match: /\bard\b|das erste|sportschau/i,
    canonicalName: "ARD / Sportschau",
    accessType: "free",
    defaultCountries: ["DE"],
    streamUrl: "https://www.sportschau.de/radsport",
  },
  {
    match: /\bzdf\b/i,
    canonicalName: "ZDF",
    accessType: "free",
    defaultCountries: ["DE"],
    streamUrl: "https://www.zdf.de/sport",
  },
  {
    match: /\bsrf\b|\brts\b|\brsi\b/i,
    canonicalName: "SRF Sport",
    accessType: "free",
    defaultCountries: ["CH"],
    streamUrl: "https://www.srf.ch/sport",
  },
  {
    match: /\borf\b/i,
    canonicalName: "ORF Sport+",
    accessType: "free",
    defaultCountries: ["AT"],
    streamUrl: "https://sport.orf.at/",
  },
  {
    match: /sporza|\bvrt\b|canvas/i,
    canonicalName: "Sporza / VRT 1",
    accessType: "free",
    defaultCountries: ["BE"],
    streamUrl: "https://sporza.be/nl/categorie/wielrennen/",
  },
  {
    match: /rtbf|tipik|auvio/i,
    canonicalName: "RTBF / Tipik",
    accessType: "free",
    defaultCountries: ["BE"],
    streamUrl: "https://auvio.rtbf.be/",
  },
  {
    match: /telenet|play\s*sports/i,
    canonicalName: "Telenet Play Sports",
    accessType: "pay",
    defaultCountries: ["BE"],
    streamUrl: "https://www.playsports.be/",
  },
  {
    match: /pickx|pick\+\s*sports|proximus/i,
    canonicalName: "Pickx+ Sports",
    accessType: "pay",
    defaultCountries: ["BE"],
    streamUrl: "https://www.pickx.be/",
  },
  {
    match: /\bnos\b|\bnpo\b/i,
    canonicalName: "NOS",
    accessType: "free",
    defaultCountries: ["NL"],
    streamUrl: "https://nos.nl/sport/wielrennen",
  },
  {
    match: /france\s*(tv|2|3|4|\.tv)/i,
    canonicalName: "France TV",
    accessType: "free",
    defaultCountries: ["FR"],
    streamUrl: "https://www.france.tv/sport/cyclisme/",
  },
  {
    match: /l['’]?\s*[eé]quipe/i,
    canonicalName: "L'Équipe",
    accessType: "free",
    defaultCountries: ["FR"],
    streamUrl: "https://www.lequipe.fr/tv/",
  },
  {
    match: /\brai\b|raiplay/i,
    canonicalName: "RAI Sport",
    accessType: "free",
    defaultCountries: ["IT"],
    streamUrl: "https://www.raiplay.it/",
  },
  {
    match: /rtve|teledeporte|eitb/i,
    canonicalName: "RTVE / Teledeporte",
    accessType: "free",
    defaultCountries: ["ES"],
    streamUrl: "https://www.rtve.es/play/deportes/",
  },
  {
    match: /tnt\s*sports/i,
    canonicalName: "TNT Sports",
    accessType: "pay",
    defaultCountries: ["GB", "IE"],
    streamUrl: "https://www.tntsports.co.uk/cycling/",
  },
  {
    match: /\bbbc\b/i,
    canonicalName: "BBC Sport",
    accessType: "free",
    defaultCountries: ["GB"],
    streamUrl: "https://www.bbc.co.uk/sport/cycling",
  },
  {
    match: /\bitv\b|s4c/i,
    canonicalName: "ITV4 / ITVX",
    accessType: "free",
    defaultCountries: ["GB"],
    streamUrl: "https://www.itv.com/watch",
  },
  {
    match: /peacock/i,
    canonicalName: "Peacock",
    accessType: "stream",
    defaultCountries: ["US"],
    streamUrl: "https://www.peacocktv.com/sports/cycling",
  },
  {
    match: /flobikes/i,
    canonicalName: "FloBikes",
    accessType: "stream",
    defaultCountries: ["US", "CA"],
    streamUrl: "https://www.flobikes.com/",
  },
  {
    match: /\bsbs\b/i,
    canonicalName: "SBS On Demand",
    accessType: "free",
    defaultCountries: ["AU"],
    streamUrl: "https://www.sbs.com.au/sport/cycling",
  },
  {
    match: /stan\s*sport/i,
    canonicalName: "Stan Sport",
    accessType: "stream",
    defaultCountries: ["AU"],
    streamUrl: "https://www.stan.com.au/sport",
  },
  {
    match: /youtube|uci\s*channel/i,
    canonicalName: "YouTube UCI",
    accessType: "free",
    defaultCountries: ["INT"],
    streamUrl: "https://www.youtube.com/@ucichannel/streams",
  },
  {
    match: /česká\s*televize|ceska\s*televize|ct\s*sport/i,
    canonicalName: "Česká televize",
    accessType: "free",
    defaultCountries: ["CZ"],
    streamUrl: "https://sport.ceskatelevize.cz/",
  },
  {
    match: /tv\s*2/i,
    canonicalName: "TV 2 Sport",
    accessType: "pay",
    defaultCountries: ["DK", "NO"],
    streamUrl: "https://sport.tv2.dk/cykling",
  },
  {
    match: /sky\s*sport/i,
    canonicalName: "Sky Sport",
    accessType: "pay",
    defaultCountries: ["NZ"],
    streamUrl: null,
  },
];

export function normalizeBroadcasterMeta(
  rawBroadcaster: string,
  hintAccessType?: TvAccessType,
  explicitStreamUrl?: string | null
): BroadcasterMeta {
  const cleaned = rawBroadcaster
    .replace(/\*+$/g, "")
    .replace(/\s+/g, " ")
    .trim();

  for (const rule of BROADCASTER_RULES) {
    if (rule.match.test(cleaned)) {
      return {
        canonicalName: rule.canonicalName,
        accessType: hintAccessType ?? rule.accessType,
        defaultCountries: rule.defaultCountries,
        streamUrl: explicitStreamUrl?.trim() || rule.streamUrl,
      };
    }
  }

  return {
    canonicalName: cleaned,
    accessType: hintAccessType ?? "pay",
    defaultCountries: ["INT"],
    streamUrl: explicitStreamUrl?.trim() || null,
  };
}

// ---------------------------------------------------------------------------
// Race Canonicalization & Fuzzy Deduplication
// ---------------------------------------------------------------------------

const RACE_MATCH_STOPWORDS = new Set([
  "uci",
  "world",
  "cup",
  "worldtour",
  "cyclo",
  "cross",
  "cyclocross",
  "cx",
  "pro",
  "series",
  "tour",
  "de",
  "la",
  "du",
  "des",
  "le",
  "les",
  "van",
  "het",
  "der",
  "den",
  "en",
  "et",
  "di",
  "del",
  "della",
  "da",
  "el",
  "al",
  "grand",
  "prix",
  "gp",
  "international",
  "internationale",
  "trophy",
  "trofee",
  "superprestige",
  "exact",
  "telenet",
  "santos",
  "women",
  "woman",
  "femmes",
  "feminin",
  "feminine",
  "donne",
  "femenina",
  "men",
  "elite",
  "u23",
  "junior",
  "juniors",
  "race",
  "classic",
  "cycling",
  "the",
  "in",
  "of",
  "am",
  "im",
]);

/**
 * Strips leading season/year markers and round numbers like "2026-2027 UCI ... #7, "
 * to produce a stable series slug base.
 */
export function cleanRaceTitleForSlug(rawName: string): string {
  return rawName
    .replace(/^\d{4}\s*[-/]\s*\d{2,4}\s+/i, "")
    .replace(/^\d{4}\s+/i, "")
    .replace(/\s+#\d+[,:\s-]*/g, " ")
    .replace(/\((?:ME|WE|MU|WU|MJ|WJ|U23|U19|ITT|TTT|RR)\)/gi, "")
    .replace(/\b(?:UCI\s+)?Cyclo-?cross\s+World\s+Cup\b/i, "UCI World Cup")
    .replace(/\s+/g, " ")
    .trim();
}

export function buildSeriesSlug(
  name: string,
  discipline: Discipline,
  gender: Gender,
  ageCategory: AgeCategory
): string {
  const cleaned = cleanRaceTitleForSlug(name);
  let base = toSlug(cleaned) || "race";

  // Strip trailing year if already embedded
  base = base.replace(/-(?:19|20)\d{2}$/, "");

  if (
    discipline === "cyclocross" &&
    !base.includes("cx") &&
    !base.includes("cross") &&
    !base.includes("world-cup")
  ) {
    base = `${base}-cx`;
  }

  if (
    gender === "women" &&
    !/(?:-women|-femmes|-donne|-femenina|-feminin|-ladies)$/.test(base)
  ) {
    base = `${base}-women`;
  } else if (gender === "mixed" && !base.includes("mixed")) {
    base = `${base}-mixed`;
  }

  if (ageCategory === "u23" && !base.includes("u23")) {
    base = `${base}-u23`;
  } else if (ageCategory === "junior" && !base.includes("junior")) {
    base = `${base}-junior`;
  }

  return base;
}

export function extractSignificantRaceTokens(name: string): Set<string> {
  const slug = toSlug(cleanRaceTitleForSlug(name));
  const tokens = slug
    .split("-")
    .filter((tok) => tok.length >= 2 && !/^\d{4}$/.test(tok) && !RACE_MATCH_STOPWORDS.has(tok));
  if (tokens.length > 0) return new Set(tokens);
  // Fallback if all tokens were stopwords (e.g. "World Championships")
  return new Set(slug.split("-").filter((tok) => tok.length >= 2));
}

export function computeRaceNameSimilarity(aName: string, bName: string): number {
  const aSlug = toSlug(cleanRaceTitleForSlug(aName));
  const bSlug = toSlug(cleanRaceTitleForSlug(bName));
  if (!aSlug || !bSlug) return 0;
  if (aSlug === bSlug) return 1;
  if (aSlug.includes(bSlug) || bSlug.includes(aSlug)) return 0.9;

  const aTokens = extractSignificantRaceTokens(aName);
  const bTokens = extractSignificantRaceTokens(bName);
  if (aTokens.size === 0 || bTokens.size === 0) return 0;

  let overlap = 0;
  for (const tok of aTokens) {
    if (bTokens.has(tok)) {
      overlap++;
    }
  }
  if (overlap === 0) return 0;

  const minSize = Math.min(aTokens.size, bTokens.size);
  const unionSize = aTokens.size + bTokens.size - overlap;
  const containment = overlap / minSize;
  const jaccard = overlap / unionSize;

  return Math.max(jaccard, containment * 0.85);
}

export interface RaceUpsertInput {
  name: string;
  season: number;
  discipline: Discipline;
  gender: Gender;
  ageCategory?: AgeCategory;
  uciClass?: string | null;
  countryCode?: string | null;
  countryName?: string | null;
  location?: string | null;
  startDate: string;
  endDate?: string | null;
  startTimeUtc?: string | null;
  isStageRace?: boolean;
  stageCount?: number;
  distanceKm?: number | null;
  elevationM?: number | null;
  profileType?: string | null;
  status?: RaceStatus;
  winnerName?: string | null;
  winnerSlug?: string | null;
  winnerNationality?: string | null;
  winnerTeam?: string | null;
  officialWebsite?: string | null;
  liveTimingUrl?: string | null;
  liveBlogUrl?: string | null;
  startlistPdfUrl?: string | null;
  sourceKey: string;
  sourceUrl?: string | null;
  extraSourceUrls?: SourceUrlsMap;
  preferredSlug?: string;
  preferredSeriesSlug?: string;
}

export function deriveRaceStatus(
  startDate: string,
  endDate: string,
  hasWinner: boolean,
  explicitStatus?: RaceStatus,
  todayIso: string = getTodayIso()
): RaceStatus {
  if (explicitStatus === "cancelled") return "cancelled";
  if (explicitStatus === "finished" || hasWinner) {
    if (endDate <= todayIso) return "finished";
  }
  if (endDate < todayIso) return "finished";
  if (startDate <= todayIso && endDate >= todayIso) {
    return explicitStatus === "finished" ? "finished" : "live";
  }
  return "upcoming";
}

function mergeSourceUrls(
  existingJson: string | null | undefined,
  sourceKey: string,
  sourceUrl?: string | null,
  extra?: SourceUrlsMap
): string {
  const map = safeJsonParse<SourceUrlsMap>(existingJson, {});
  if (sourceUrl) {
    map[sourceKey] = sourceUrl;
  }
  if (extra) {
    for (const [k, v] of Object.entries(extra)) {
      if (v) map[k] = v;
    }
  }
  return JSON.stringify(map);
}

export function findMatchingRace(
  input: {
    name: string;
    season: number;
    discipline: Discipline;
    gender: Gender;
    ageCategory: AgeCategory;
    startDate: string;
    endDate: string;
    countryCode?: string | null;
    seriesSlug?: string;
    slug?: string;
    fcRaceId?: string;
    cx24RaceId?: string;
    uciEventCode?: string;
  },
  database: AppDatabase = getDb()
): RaceRow | null {
  // 1. Exact slug match
  if (input.slug) {
    const exact = database
      .select()
      .from(races)
      .where(eq(races.slug, input.slug))
      .get();
    if (exact && Math.abs(diffDaysIso(exact.startDate, input.startDate)) <= 10) {
      return exact;
    }
  }

  // 2. Date-window candidate scan (+/- 3 days around startDate, same discipline/gender/ageCategory)
  const windowStart = addDaysIso(input.startDate, -3);
  const windowEnd = addDaysIso(input.startDate, 3);

  const candidates = database
    .select()
    .from(races)
    .where(
      and(
        eq(races.discipline, input.discipline),
        eq(races.gender, input.gender),
        eq(races.ageCategory, input.ageCategory),
        gte(races.startDate, windowStart),
        lte(races.startDate, windowEnd)
      )
    )
    .all();

  if (candidates.length === 0) {
    return null;
  }

  let best: RaceRow | null = null;
  let bestScore = 0;

  for (const cand of candidates) {
    const urls = safeJsonParse<SourceUrlsMap>(cand.sourceUrlsJson, {});

    // Strong external-ID join
    if (input.fcRaceId && urls.fcRaceId === input.fcRaceId) return cand;
    if (input.cx24RaceId && urls.cx24RaceId === input.cx24RaceId) return cand;
    if (input.uciEventCode && urls.uciEventCode === input.uciEventCode) return cand;

    // Exact seriesSlug within +/- 3 days
    if (input.seriesSlug && cand.seriesSlug === input.seriesSlug) {
      return cand;
    }

    // Country mismatch guard (if both specify a 2-letter country code)
    if (
      input.countryCode &&
      cand.countryCode &&
      input.countryCode !== cand.countryCode
    ) {
      continue;
    }

    const sim = computeRaceNameSimilarity(input.name, cand.name);
    const dayBonus = cand.startDate === input.startDate ? 0.1 : 0;
    const score = sim + dayBonus;

    if (sim >= 0.65 && score > bestScore) {
      best = cand;
      bestScore = score;
    }
  }

  return best;
}

/**
 * Upserts a race with canonical slug generation, cross-source fuzzy deduplication,
 * and non-destructive field merging.
 */
export function upsertRaceNormalized(
  input: RaceUpsertInput,
  database: AppDatabase = getDb()
): { race: RaceRow; created: boolean } {
  const ageCategory: AgeCategory = input.ageCategory ?? "elite";
  const endDate = input.endDate && input.endDate >= input.startDate ? input.endDate : input.startDate;
  const countryCode = resolveCountryCode(input.countryCode ?? input.countryName);
  const countryName =
    input.countryName?.trim() ||
    (countryCode ? getCountryName(countryCode, "en") : null);

  const seriesSlug =
    input.preferredSeriesSlug ||
    buildSeriesSlug(input.name, input.discipline, input.gender, ageCategory);
  const baseSlug = input.preferredSlug || `${seriesSlug}-${input.season}`;

  const existing = findMatchingRace(
    {
      name: input.name,
      season: input.season,
      discipline: input.discipline,
      gender: input.gender,
      ageCategory,
      startDate: input.startDate,
      endDate,
      countryCode,
      seriesSlug,
      slug: baseSlug,
      fcRaceId: input.extraSourceUrls?.fcRaceId,
      cx24RaceId: input.extraSourceUrls?.cx24RaceId,
      uciEventCode: input.extraSourceUrls?.uciEventCode,
    },
    database
  );

  const now = new Date().toISOString();
  const isStageRace =
    input.isStageRace !== undefined
      ? input.isStageRace
      : endDate > input.startDate && input.discipline === "road";

  const normWinner = input.winnerName
    ? normalizeRiderName(input.winnerName)
    : null;
  const winnerName = normWinner?.fullName || null;
  const winnerSlug = input.winnerSlug || normWinner?.slug || null;
  const winnerNationality = resolveCountryCode(input.winnerNationality);

  if (existing) {
    const mergedWinnerName = winnerName || existing.winnerName;
    const mergedEndDate =
      endDate > existing.endDate && existing.startDate === input.startDate
        ? endDate
        : existing.endDate;
    const mergedIsStageRace =
      existing.isStageRace || isStageRace || mergedEndDate > existing.startDate;
    const mergedStatus = deriveRaceStatus(
      existing.startDate,
      mergedEndDate,
      Boolean(mergedWinnerName),
      input.status ?? (existing.status as RaceStatus)
    );

    const mergedSourceUrls = mergeSourceUrls(
      existing.sourceUrlsJson,
      input.sourceKey,
      input.sourceUrl,
      input.extraSourceUrls
    );

    // Prefer cleaner display name (avoid overwriting concise name with verbose UCI prefix)
    const preferIncomingName =
      !existing.name ||
      (/^\d{4}[-/]\d{4}\s+UCI/i.test(existing.name) &&
        !/^\d{4}[-/]\d{4}\s+UCI/i.test(input.name));

    const updated = database
      .update(races)
      .set({
        name: preferIncomingName ? input.name.trim() : existing.name,
        uciClass:
          (input.uciClass && (!existing.uciClass || input.uciClass.length > existing.uciClass.length))
            ? input.uciClass
            : existing.uciClass,
        countryCode: existing.countryCode ?? countryCode,
        countryName: existing.countryName ?? countryName,
        location: input.location?.trim() || existing.location,
        endDate: mergedEndDate,
        startTimeUtc: input.startTimeUtc || existing.startTimeUtc,
        isStageRace: mergedIsStageRace,
        stageCount: Math.max(
          existing.stageCount ?? 1,
          input.stageCount ?? (mergedIsStageRace ? 2 : 1)
        ),
        distanceKm: input.distanceKm ?? existing.distanceKm,
        elevationM: input.elevationM ?? existing.elevationM,
        profileType:
          (input.profileType && input.profileType !== "unknown")
            ? normalizeProfileType(input.profileType, input.discipline)
            : existing.profileType,
        status: mergedStatus,
        winnerName: mergedWinnerName,
        winnerSlug: winnerSlug || existing.winnerSlug,
        winnerNationality: winnerNationality || existing.winnerNationality,
        winnerTeam: input.winnerTeam?.trim() || existing.winnerTeam,
        officialWebsite: input.officialWebsite?.trim() || existing.officialWebsite,
        liveTimingUrl: input.liveTimingUrl?.trim() || existing.liveTimingUrl,
        liveBlogUrl: input.liveBlogUrl?.trim() || existing.liveBlogUrl,
        startlistPdfUrl: input.startlistPdfUrl?.trim() || existing.startlistPdfUrl,
        sourceUrlsJson: mergedSourceUrls,
        updatedAt: now,
      })
      .where(eq(races.id, existing.id))
      .returning()
      .get();

    return { race: updated ?? existing, created: false };
  }

  // Ensure unique slug if another unrelated edition in the same season already used baseSlug
  let uniqueSlug = baseSlug;
  const slugCollision = database
    .select({ id: races.id })
    .from(races)
    .where(eq(races.slug, uniqueSlug))
    .get();
  if (slugCollision) {
    uniqueSlug = `${baseSlug}-${input.startDate.slice(5, 10)}`;
    const secondCollision = database
      .select({ id: races.id })
      .from(races)
      .where(eq(races.slug, uniqueSlug))
      .get();
    if (secondCollision) {
      uniqueSlug = `${uniqueSlug}-${toSlug(input.sourceKey)}-${Date.now().toString(36).slice(-4)}`;
    }
  }

  const status = deriveRaceStatus(
    input.startDate,
    endDate,
    Boolean(winnerName),
    input.status
  );

  const inserted = database
    .insert(races)
    .values({
      slug: uniqueSlug,
      seriesSlug,
      name: input.name.trim(),
      season: input.season,
      discipline: input.discipline,
      gender: input.gender,
      ageCategory,
      uciClass: input.uciClass?.trim() || null,
      countryCode,
      countryName,
      location: input.location?.trim() || null,
      startDate: input.startDate,
      endDate,
      startTimeUtc: input.startTimeUtc ?? null,
      isStageRace,
      stageCount: input.stageCount ?? 1,
      distanceKm: input.distanceKm ?? null,
      elevationM: input.elevationM ?? null,
      profileType: input.profileType
        ? normalizeProfileType(input.profileType, input.discipline)
        : input.discipline === "cyclocross"
          ? "cx"
          : null,
      status,
      winnerName,
      winnerSlug,
      winnerNationality,
      winnerTeam: input.winnerTeam?.trim() || null,
      officialWebsite: input.officialWebsite?.trim() || null,
      liveTimingUrl: input.liveTimingUrl?.trim() || null,
      liveBlogUrl: input.liveBlogUrl?.trim() || null,
      startlistPdfUrl: input.startlistPdfUrl?.trim() || null,
      sourceUrlsJson: mergeSourceUrls(
        null,
        input.sourceKey,
        input.sourceUrl,
        input.extraSourceUrls
      ),
      createdAt: now,
      updatedAt: now,
    })
    .returning()
    .get();

  return { race: inserted, created: true };
}

// ---------------------------------------------------------------------------
// Team & Rider Normalized Upserts
// ---------------------------------------------------------------------------

export interface TeamUpsertInput {
  name: string;
  code?: string | null;
  discipline: Discipline;
  gender: Gender;
  category?: string | null;
  countryCode?: string | null;
  season?: number | null;
  uciRank?: number | null;
  uciPoints?: number | null;
  seasonWins?: number | null;
  jerseyColor?: string | null;
  sourceKey: string;
  sourceUrl?: string | null;
  extraSourceUrls?: SourceUrlsMap;
}

const ROAD_TEAM_CATEGORY_REGEX =
  /\b(wt|wwt|worldteam|worldtour|proteam|prt|pro\s*team|continental|cti|ctw)\b/i;

function computeMergedTeamDiscipline(
  existingDiscipline: string,
  existingCategory: string | null | undefined,
  incomingDiscipline: Discipline,
  incomingCategory: string | null | undefined
): string {
  const existingIsRoad =
    existingDiscipline === "road" ||
    existingDiscipline === "both" ||
    ROAD_TEAM_CATEGORY_REGEX.test(existingCategory ?? "");
  const incomingIsRoad =
    incomingDiscipline === "road" ||
    ROAD_TEAM_CATEGORY_REGEX.test(incomingCategory ?? "");

  if (existingDiscipline === "both") return "both";
  if (existingIsRoad && incomingDiscipline === "cyclocross") {
    return "both";
  }
  if (existingDiscipline === "cyclocross" && incomingIsRoad) {
    return "both";
  }
  if (existingIsRoad) return "road";
  return incomingDiscipline;
}

export function upsertTeamNormalized(
  input: TeamUpsertInput,
  database: AppDatabase = getDb()
): { team: TeamRow; created: boolean } {
  const cleanedName = input.name.replace(/\s+/g, " ").trim();
  const baseSlug = toSlug(cleanedName);
  const nameHasWomenMarker =
    /(?:^|-)(?:women|femmes|ladies|wom|donne|femenina|feminin)(?:-|$)/.test(
      baseSlug
    );
  const slug =
    input.gender === "women" && !nameHasWomenMarker
      ? `${baseSlug}-women`
      : baseSlug;
  const code = input.code?.trim().toUpperCase().slice(0, 6) || null;
  const countryCode = resolveCountryCode(input.countryCode);
  const now = new Date().toISOString();

  // Strictly match same gender so Men's WT and Women's WWT teams never collide!
  let existing = database
    .select()
    .from(teams)
    .where(and(eq(teams.slug, slug), eq(teams.gender, input.gender)))
    .get();

  if (!existing && slug !== baseSlug) {
    existing = database
      .select()
      .from(teams)
      .where(and(eq(teams.slug, baseSlug), eq(teams.gender, input.gender)))
      .get();
  }

  if (!existing && code && code.length === 3) {
    existing = database
      .select()
      .from(teams)
      .where(and(eq(teams.code, code), eq(teams.gender, input.gender)))
      .get();
  }

  if (existing) {
    const mergedDiscipline = computeMergedTeamDiscipline(
      existing.discipline,
      existing.category,
      input.discipline,
      input.category
    );

    const existingIsRoadCat = ROAD_TEAM_CATEGORY_REGEX.test(
      existing.category ?? ""
    );
    const incomingIsRoadCat = ROAD_TEAM_CATEGORY_REGEX.test(
      input.category ?? ""
    );
    // Never overwrite a Road WT/ProTeam/WWT/Continental category with generic CX category
    const nextCategory =
      input.category?.trim() &&
      !(existingIsRoadCat && !incomingIsRoadCat && input.discipline === "cyclocross")
        ? input.category.trim()
        : existing.category;

    const updated = database
      .update(teams)
      .set({
        name:
          cleanedName.length > 2 &&
          existing.name === existing.name.toUpperCase() &&
          cleanedName !== cleanedName.toUpperCase()
            ? cleanedName
            : existing.name,
        code: code || existing.code,
        discipline: mergedDiscipline,
        category: nextCategory,
        countryCode: countryCode || existing.countryCode,
        season: input.season ?? existing.season,
        uciRank: input.uciRank ?? existing.uciRank,
        uciPoints: input.uciPoints ?? existing.uciPoints,
        seasonWins:
          input.seasonWins !== null && input.seasonWins !== undefined
            ? Math.max(existing.seasonWins ?? 0, input.seasonWins)
            : existing.seasonWins,
        jerseyColor: input.jerseyColor ?? existing.jerseyColor,
        sourceUrlsJson: mergeSourceUrls(
          existing.sourceUrlsJson,
          input.sourceKey,
          input.sourceUrl,
          input.extraSourceUrls
        ),
        updatedAt: now,
      })
      .where(eq(teams.id, existing.id))
      .returning()
      .get();

    return { team: updated ?? existing, created: false };
  }

  let finalSlug = slug || `team-${Date.now().toString(36)}`;
  const collision = database
    .select({ id: teams.id })
    .from(teams)
    .where(eq(teams.slug, finalSlug))
    .get();
  if (collision) {
    finalSlug =
      input.gender === "women" && !finalSlug.endsWith("-women")
        ? `${finalSlug}-women`
        : `${finalSlug}-${input.discipline}`;
    const secondCollision = database
      .select({ id: teams.id })
      .from(teams)
      .where(eq(teams.slug, finalSlug))
      .get();
    if (secondCollision) {
      finalSlug = `${finalSlug}-${input.gender}`;
    }
  }

  const inserted = database
    .insert(teams)
    .values({
      slug: finalSlug,
      name: cleanedName,
      code,
      discipline: input.discipline,
      gender: input.gender,
      category: input.category?.trim() || null,
      countryCode,
      season: input.season ?? null,
      uciRank: input.uciRank ?? null,
      uciPoints: input.uciPoints ?? null,
      seasonWins: input.seasonWins ?? 0,
      jerseyColor: input.jerseyColor ?? null,
      sourceUrlsJson: mergeSourceUrls(
        null,
        input.sourceKey,
        input.sourceUrl,
        input.extraSourceUrls
      ),
      updatedAt: now,
    })
    .returning()
    .get();

  return { team: inserted, created: true };
}

export function isNationalTeamName(name: string | null | undefined): boolean {
  if (!name) return false;
  const cleaned = name.trim();
  if (!cleaned) return false;
  if (/^national\s+team\b/i.test(cleaned)) return true;
  const code = COUNTRY_NAME_TO_ISO2[cleaned.toLowerCase()];
  return Boolean(code && code !== "EU" && code !== "INT");
}

export interface RiderUpsertInput {
  fullName: string;
  firstName?: string | null;
  lastName?: string | null;
  slug?: string | null;
  nationality?: string | null;
  gender?: Gender;
  birthDate?: string | null;
  birthPlace?: string | null;
  heightCm?: number | null;
  weightKg?: number | null;
  teamId?: number | null;
  teamName?: string | null;
  discipline?: Discipline;
  specialty?: string | null;
  uciRoadRank?: number | null;
  uciRoadPoints?: number | null;
  uciCxRank?: number | null;
  uciCxPoints?: number | null;
  preserveExistingUciRank?: boolean;
  careerWins?: number | null;
  palmares?: PalmaresItem[] | null;
  upcomingProgram?: UpcomingProgramItem[] | null;
  sourceKey: string;
  sourceUrl?: string | null;
  extraSourceUrls?: SourceUrlsMap;
}

function mergeDisciplinesCsv(
  existingCsv: string | null | undefined,
  added?: Discipline
): string {
  const set = new Set(
    (existingCsv || "")
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean)
  );
  if (added) set.add(added);
  if (set.size === 0) set.add("road");
  return Array.from(set).sort().join(",");
}

export function upsertRiderNormalized(
  input: RiderUpsertInput,
  database: AppDatabase = getDb()
): { rider: RiderRow; created: boolean } | null {
  const norm = normalizeRiderName(
    input.fullName,
    input.firstName,
    input.lastName
  );
  const slug = (input.slug ? toSlug(input.slug) : "") || norm.slug;
  if (!slug || !norm.fullName) return null;

  const nationality = resolveCountryCode(input.nationality);
  const now = new Date().toISOString();
  const incomingTeamName = input.teamName?.trim() || null;
  const incomingIsNational = isNationalTeamName(incomingTeamName);

  const existing = database
    .select()
    .from(riders)
    .where(eq(riders.slug, slug))
    .get();

  if (existing) {
    const mergedDisciplines = mergeDisciplinesCsv(
      existing.disciplines,
      input.discipline
    );

    const existingHasTradeTeam =
      Boolean(existing.teamName) && !isNationalTeamName(existing.teamName);
    const nextTeamName =
      incomingTeamName && !(incomingIsNational && existingHasTradeTeam)
        ? incomingTeamName
        : existing.teamName;
    const nextTeamId =
      input.teamId !== null &&
      input.teamId !== undefined &&
      !(incomingIsNational && existingHasTradeTeam)
        ? input.teamId
        : existing.teamId;

    const nextRoadRank = input.preserveExistingUciRank
      ? existing.uciRoadRank ?? input.uciRoadRank ?? null
      : input.uciRoadRank ?? existing.uciRoadRank;
    const nextRoadPoints = input.preserveExistingUciRank
      ? existing.uciRoadPoints ?? input.uciRoadPoints ?? null
      : input.uciRoadPoints ?? existing.uciRoadPoints;
    const nextCxRank = input.preserveExistingUciRank
      ? existing.uciCxRank ?? input.uciCxRank ?? null
      : input.uciCxRank ?? existing.uciCxRank;
    const nextCxPoints = input.preserveExistingUciRank
      ? existing.uciCxPoints ?? input.uciCxPoints ?? null
      : input.uciCxPoints ?? existing.uciCxPoints;

    const updated = database
      .update(riders)
      .set({
        fullName:
          existing.fullName === existing.fullName.toUpperCase() &&
          norm.fullName !== norm.fullName.toUpperCase()
            ? norm.fullName
            : existing.fullName,
        firstName: existing.firstName || norm.firstName,
        lastName: existing.lastName || norm.lastName,
        nationality: nationality || existing.nationality,
        gender: input.gender ?? (existing.gender as Gender),
        birthDate: input.birthDate || existing.birthDate,
        birthPlace: input.birthPlace || existing.birthPlace,
        heightCm: input.heightCm ?? existing.heightCm,
        weightKg: input.weightKg ?? existing.weightKg,
        teamId: nextTeamId,
        teamName: nextTeamName,
        disciplines: mergedDisciplines,
        specialty: input.specialty || existing.specialty,
        uciRoadRank: nextRoadRank,
        uciRoadPoints: nextRoadPoints,
        uciCxRank: nextCxRank,
        uciCxPoints: nextCxPoints,
        careerWins:
          input.careerWins !== null && input.careerWins !== undefined
            ? Math.max(existing.careerWins ?? 0, input.careerWins)
            : existing.careerWins,
        palmaresJson:
          input.palmares && input.palmares.length > 0
            ? JSON.stringify(input.palmares)
            : existing.palmaresJson,
        upcomingProgramJson:
          input.upcomingProgram && input.upcomingProgram.length > 0
            ? JSON.stringify(input.upcomingProgram)
            : existing.upcomingProgramJson,
        sourceUrlsJson: mergeSourceUrls(
          existing.sourceUrlsJson,
          input.sourceKey,
          input.sourceUrl,
          input.extraSourceUrls
        ),
        updatedAt: now,
      })
      .where(eq(riders.id, existing.id))
      .returning()
      .get();

    return { rider: updated ?? existing, created: false };
  }

  const inserted = database
    .insert(riders)
    .values({
      slug,
      fullName: norm.fullName,
      firstName: norm.firstName,
      lastName: norm.lastName,
      nationality,
      gender: input.gender ?? "men",
      birthDate: input.birthDate ?? null,
      birthPlace: input.birthPlace ?? null,
      heightCm: input.heightCm ?? null,
      weightKg: input.weightKg ?? null,
      teamId: incomingIsNational ? null : (input.teamId ?? null),
      teamName: incomingIsNational ? null : incomingTeamName,
      disciplines: input.discipline ?? "road",
      specialty: input.specialty ?? null,
      uciRoadRank: input.uciRoadRank ?? null,
      uciRoadPoints: input.uciRoadPoints ?? null,
      uciCxRank: input.uciCxRank ?? null,
      uciCxPoints: input.uciCxPoints ?? null,
      careerWins: input.careerWins ?? 0,
      palmaresJson:
        input.palmares && input.palmares.length > 0
          ? JSON.stringify(input.palmares)
          : null,
      upcomingProgramJson:
        input.upcomingProgram && input.upcomingProgram.length > 0
          ? JSON.stringify(input.upcomingProgram)
          : null,
      sourceUrlsJson: mergeSourceUrls(
        null,
        input.sourceKey,
        input.sourceUrl,
        input.extraSourceUrls
      ),
      updatedAt: now,
    })
    .returning()
    .get();

  return { rider: inserted, created: true };
}

// ---------------------------------------------------------------------------
// Race History Upsert
// ---------------------------------------------------------------------------

export function upsertRaceHistoryEntry(
  input: {
    seriesSlug: string;
    year: number;
    raceName: string;
    winnerName: string;
    winnerSlug?: string | null;
    winnerNationality?: string | null;
    winnerTeam?: string | null;
    secondName?: string | null;
    thirdName?: string | null;
    source: string;
  },
  database: AppDatabase = getDb()
): void {
  const normWinner = normalizeRiderName(input.winnerName);
  if (!normWinner.fullName || !input.seriesSlug || !Number.isFinite(input.year)) {
    return;
  }

  const existing = database
    .select()
    .from(raceHistory)
    .where(
      and(
        eq(raceHistory.seriesSlug, input.seriesSlug),
        eq(raceHistory.year, input.year)
      )
    )
    .get();

  if (existing) {
    database
      .update(raceHistory)
      .set({
        winnerName: existing.winnerName || normWinner.fullName,
        winnerSlug: input.winnerSlug || normWinner.slug || existing.winnerSlug,
        winnerNationality:
          resolveCountryCode(input.winnerNationality) ||
          existing.winnerNationality,
        winnerTeam: input.winnerTeam?.trim() || existing.winnerTeam,
        secondName: input.secondName?.trim() || existing.secondName,
        thirdName: input.thirdName?.trim() || existing.thirdName,
      })
      .where(eq(raceHistory.id, existing.id))
      .run();
    return;
  }

  database
    .insert(raceHistory)
    .values({
      seriesSlug: input.seriesSlug,
      year: input.year,
      raceName: input.raceName.trim(),
      winnerName: normWinner.fullName,
      winnerSlug: input.winnerSlug || normWinner.slug || null,
      winnerNationality: resolveCountryCode(input.winnerNationality),
      winnerTeam: input.winnerTeam?.trim() || null,
      secondName: input.secondName?.trim() || null,
      thirdName: input.thirdName?.trim() || null,
      source: input.source,
    })
    .run();
}

// ---------------------------------------------------------------------------
// TV Broadcast Upsert (Strictly Preserves isManual = 1 User Overrides!)
// ---------------------------------------------------------------------------

export interface NormalizedTvBroadcastEntry {
  raceId: number | null;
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
}

/**
 * Replaces automated (`isManual = 0`) TV broadcasts for a given `(source, scope)`
 * while ALWAYS preserving every `isManual = 1` user override untouched!
 */
export function upsertTvBroadcastsForSource(
  source: string,
  entries: NormalizedTvBroadcastEntry[],
  scope: { raceId?: number | null; date?: string; raceNameFallback?: string },
  database: AppDatabase = getDb()
): number {
  const now = new Date().toISOString();

  // Deduplicate incoming entries cleanly by (raceId/fallback, date, countryCode, broadcaster)
  const deduped = new Map<string, NormalizedTvBroadcastEntry & { countryCode: string; broadcaster: string; accessType: TvAccessType; streamUrl: string | null }>();

  for (const entry of entries) {
    const rawBroadcaster = entry.broadcaster?.trim() ?? "";
    if (!rawBroadcaster || !entry.date?.trim()) continue;
    // Reject garbage broadcasters (pure numbers, dates, distances, or long editorial headlines)
    if (
      /^\d+$/.test(rawBroadcaster) ||
      /^\d{1,2}[./-]\d{1,2}/.test(rawBroadcaster) ||
      /\b\d+(?:[.,]\d+)?\s*km\b/i.test(rawBroadcaster) ||
      rawBroadcaster.length > 65 ||
      rawBroadcaster.split(/\s+/).length > 8
    ) {
      continue;
    }

    const countryCode = resolveCountryCode(entry.countryCode);
    // Strictly require valid uppercase 2-letter ISO/EU code or "INT"
    if (!countryCode || !isValidCountryCode(countryCode)) {
      continue;
    }

    const meta = normalizeBroadcasterMeta(
      rawBroadcaster,
      entry.accessType,
      entry.streamUrl
    );
    const key = [
      entry.raceId ?? entry.raceNameFallback ?? "",
      entry.date,
      countryCode,
      meta.canonicalName.toLowerCase(),
    ].join("|");

    if (!deduped.has(key)) {
      deduped.set(key, {
        ...entry,
        countryCode,
        countryName:
          entry.countryName?.trim() ||
          getCountryName(countryCode, "en") ||
          countryCode,
        broadcaster: meta.canonicalName,
        accessType: meta.accessType,
        streamUrl: meta.streamUrl,
      });
    }
  }

  let insertedCount = 0;

  database.transaction((tx) => {
    // Delete ONLY non-manual rows matching this source + scope
    if (scope.raceId !== undefined && scope.raceId !== null) {
      const conds = [
        eq(tvBroadcasts.source, source),
        eq(tvBroadcasts.isManual, 0),
        eq(tvBroadcasts.raceId, scope.raceId),
      ];
      if (scope.date) {
        conds.push(eq(tvBroadcasts.date, scope.date));
      }
      tx.delete(tvBroadcasts).where(and(...conds)).run();
    } else if (scope.date) {
      const conds = [
        eq(tvBroadcasts.source, source),
        eq(tvBroadcasts.isManual, 0),
        isNull(tvBroadcasts.raceId),
        eq(tvBroadcasts.date, scope.date),
      ];
      if (scope.raceNameFallback) {
        conds.push(eq(tvBroadcasts.raceNameFallback, scope.raceNameFallback));
      }
      tx.delete(tvBroadcasts).where(and(...conds)).run();
    }

    // Check existing manual overrides so we don't duplicate a user-edited channel slot
    const manualRows =
      scope.raceId !== undefined && scope.raceId !== null
        ? tx
            .select()
            .from(tvBroadcasts)
            .where(
              and(
                eq(tvBroadcasts.isManual, 1),
                eq(tvBroadcasts.raceId, scope.raceId)
              )
            )
            .all()
        : scope.date
          ? tx
              .select()
              .from(tvBroadcasts)
              .where(
                and(
                  eq(tvBroadcasts.isManual, 1),
                  eq(tvBroadcasts.date, scope.date)
                )
              )
              .all()
          : [];

    const manualSlotKeys = new Set(
      manualRows.map((m) =>
        `${m.raceId ?? ""}|${m.date}|${m.countryCode.toUpperCase()}|${m.broadcaster.toLowerCase()}`
      )
    );

    for (const item of deduped.values()) {
      const slotKey = `${item.raceId ?? ""}|${item.date}|${item.countryCode.toUpperCase()}|${item.broadcaster.toLowerCase()}`;
      if (manualSlotKeys.has(slotKey)) {
        continue;
      }

      tx.insert(tvBroadcasts)
        .values({
          raceId: item.raceId,
          raceNameFallback: item.raceNameFallback?.trim() || null,
          stageId: item.stageId ?? null,
          countryCode: item.countryCode,
          countryName: item.countryName ?? null,
          broadcaster: item.broadcaster,
          accessType: item.accessType,
          startTimeUtc: item.startTimeUtc ?? null,
          endTimeUtc: item.endTimeUtc ?? null,
          date: item.date,
          streamUrl: item.streamUrl ?? null,
          guideUrl: item.guideUrl ?? null,
          notes: item.notes?.trim() || null,
          source,
          isManual: 0,
          updatedAt: now,
        })
        .run();
      insertedCount++;
    }
  });

  return insertedCount;
}

// ---------------------------------------------------------------------------
// Live Event Upsert (Merges Tracker Links & Updates Across Sources)
// ---------------------------------------------------------------------------

export interface LiveEventUpsertInput {
  raceId?: number | null;
  slug: string;
  raceName: string;
  stageName?: string | null;
  discipline: Discipline;
  gender: Gender;
  uciClass?: string | null;
  date: string;
  startTimeUtc?: string | null;
  status: LiveEventStatus;
  routeSummary?: string | null;
  distanceKm?: number | null;
  kmRemaining?: number | null;
  progressPct?: number | null;
  trackerLinks?: TrackerLink[];
  liveUpdates?: LiveUpdateItem[];
  podium?: PodiumEntry[];
  source: string;
}

export function mergeTrackerLinks(
  existing: TrackerLink[],
  incoming: TrackerLink[]
): TrackerLink[] {
  const byUrl = new Map<string, TrackerLink>();
  for (const link of [...existing, ...incoming]) {
    if (!link.url) continue;
    const key = link.url.trim();
    if (!byUrl.has(key)) {
      byUrl.set(key, link);
    }
  }
  return Array.from(byUrl.values());
}

export function upsertLiveEventNormalized(
  input: LiveEventUpsertInput,
  database: AppDatabase = getDb()
): void {
  const now = new Date().toISOString();
  const existing = database
    .select()
    .from(liveEvents)
    .where(
      input.raceId
        ? or(eq(liveEvents.slug, input.slug), and(eq(liveEvents.raceId, input.raceId), eq(liveEvents.date, input.date)))
        : eq(liveEvents.slug, input.slug)
    )
    .get();

  if (existing) {
    const prevLinks = safeJsonParse<TrackerLink[]>(existing.trackerLinksJson, []);
    const nextLinks = mergeTrackerLinks(prevLinks, input.trackerLinks ?? []);

    const prevUpdates = safeJsonParse<LiveUpdateItem[]>(existing.liveUpdatesJson, []);
    const nextUpdates =
      input.liveUpdates && input.liveUpdates.length > 0
        ? input.liveUpdates
        : prevUpdates;

    const prevPodium = safeJsonParse<PodiumEntry[]>(existing.podiumJson, []);
    const nextPodium =
      input.podium && input.podium.length > 0 ? input.podium : prevPodium;

    database
      .update(liveEvents)
      .set({
        raceId: input.raceId ?? existing.raceId,
        raceName: input.raceName || existing.raceName,
        stageName: input.stageName || existing.stageName,
        uciClass: input.uciClass || existing.uciClass,
        startTimeUtc: input.startTimeUtc || existing.startTimeUtc,
        status: input.status,
        routeSummary: input.routeSummary || existing.routeSummary,
        distanceKm: input.distanceKm ?? existing.distanceKm,
        kmRemaining: input.kmRemaining ?? existing.kmRemaining,
        progressPct: input.progressPct ?? existing.progressPct,
        trackerLinksJson: JSON.stringify(nextLinks),
        liveUpdatesJson: JSON.stringify(nextUpdates),
        podiumJson: JSON.stringify(nextPodium),
        source: existing.source || input.source,
        updatedAt: now,
      })
      .where(eq(liveEvents.id, existing.id))
      .run();
    return;
  }

  database
    .insert(liveEvents)
    .values({
      raceId: input.raceId ?? null,
      slug: input.slug,
      raceName: input.raceName,
      stageName: input.stageName ?? null,
      discipline: input.discipline,
      gender: input.gender,
      uciClass: input.uciClass ?? null,
      date: input.date,
      startTimeUtc: input.startTimeUtc ?? null,
      status: input.status,
      routeSummary: input.routeSummary ?? null,
      distanceKm: input.distanceKm ?? null,
      kmRemaining: input.kmRemaining ?? null,
      progressPct: input.progressPct ?? null,
      trackerLinksJson: JSON.stringify(input.trackerLinks ?? []),
      liveUpdatesJson: JSON.stringify(input.liveUpdates ?? []),
      podiumJson: JSON.stringify(input.podium ?? []),
      source: input.source,
      updatedAt: now,
    })
    .run();
}
