import type { CountryInfo, Language, UciClassMeta } from "./types";

// ---------------------------------------------------------------------------
// Safe JSON parsing & slug generation
// ---------------------------------------------------------------------------

export function safeJsonParse<T>(
  raw: string | null | undefined,
  fallback: T
): T {
  if (!raw || typeof raw !== "string") {
    return fallback;
  }
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

const SLUG_CHAR_REPLACEMENTS: Record<string, string> = {
  ß: "ss",
  ø: "o",
  Ø: "o",
  ł: "l",
  Ł: "l",
  đ: "d",
  Đ: "d",
  æ: "ae",
  Æ: "ae",
  œ: "oe",
  Œ: "oe",
  þ: "th",
  Þ: "th",
  ð: "d",
  Ð: "d",
};

/**
 * Converts an arbitrary string (e.g. "Tadej Pogačar", "Tour de France 2026")
 * into a canonical lowercase ASCII URL slug.
 */
export function toSlug(input: string): string {
  if (!input) return "";
  let s = input.trim();
  for (const [char, replacement] of Object.entries(SLUG_CHAR_REPLACEMENTS)) {
    if (s.includes(char)) {
      s = s.split(char).join(replacement);
    }
  }
  return s
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-");
}

// ---------------------------------------------------------------------------
// Country metadata, IOC -> ISO-2 mapping, and flag helpers
// ---------------------------------------------------------------------------

export function isoToFlagEmoji(iso2: string): string {
  const code = iso2.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(code)) {
    return "🏳️";
  }
  if (code === "INT" || code === "EU") {
    return code === "EU" ? "🇪🇺" : "🌍";
  }
  const offset = 0x1f1e6 - 65;
  return String.fromCodePoint(
    code.charCodeAt(0) + offset,
    code.charCodeAt(1) + offset
  );
}

const COUNTRY_LIST: ReadonlyArray<Omit<CountryInfo, "flag"> & { flag?: string }> = [
  { code: "DE", nameDe: "Deutschland", nameEn: "Germany", iocCode: "GER" },
  { code: "AT", nameDe: "Österreich", nameEn: "Austria", iocCode: "AUT" },
  { code: "CH", nameDe: "Schweiz", nameEn: "Switzerland", iocCode: "SUI" },
  { code: "BE", nameDe: "Belgien", nameEn: "Belgium", iocCode: "BEL" },
  { code: "NL", nameDe: "Niederlande", nameEn: "Netherlands", iocCode: "NED" },
  { code: "FR", nameDe: "Frankreich", nameEn: "France", iocCode: "FRA" },
  { code: "IT", nameDe: "Italien", nameEn: "Italy", iocCode: "ITA" },
  { code: "ES", nameDe: "Spanien", nameEn: "Spain", iocCode: "ESP" },
  { code: "GB", nameDe: "Großbritannien", nameEn: "Great Britain", iocCode: "GBR" },
  { code: "US", nameDe: "USA", nameEn: "United States", iocCode: "USA" },
  { code: "DK", nameDe: "Dänemark", nameEn: "Denmark", iocCode: "DEN" },
  { code: "SI", nameDe: "Slowenien", nameEn: "Slovenia", iocCode: "SLO" },
  { code: "NO", nameDe: "Norwegen", nameEn: "Norway", iocCode: "NOR" },
  { code: "SE", nameDe: "Schweden", nameEn: "Sweden", iocCode: "SWE" },
  { code: "FI", nameDe: "Finnland", nameEn: "Finland", iocCode: "FIN" },
  { code: "AU", nameDe: "Australien", nameEn: "Australia", iocCode: "AUS" },
  { code: "NZ", nameDe: "Neuseeland", nameEn: "New Zealand", iocCode: "NZL" },
  { code: "CA", nameDe: "Kanada", nameEn: "Canada", iocCode: "CAN" },
  { code: "CO", nameDe: "Kolumbien", nameEn: "Colombia", iocCode: "COL" },
  { code: "EC", nameDe: "Ecuador", nameEn: "Ecuador", iocCode: "ECU" },
  { code: "PL", nameDe: "Polen", nameEn: "Poland", iocCode: "POL" },
  { code: "CZ", nameDe: "Tschechien", nameEn: "Czechia", iocCode: "CZE" },
  { code: "SK", nameDe: "Slowakei", nameEn: "Slovakia", iocCode: "SVK" },
  { code: "PT", nameDe: "Portugal", nameEn: "Portugal", iocCode: "POR" },
  { code: "IE", nameDe: "Irland", nameEn: "Ireland", iocCode: "IRL" },
  { code: "LU", nameDe: "Luxemburg", nameEn: "Luxembourg", iocCode: "LUX" },
  { code: "ZA", nameDe: "Südafrika", nameEn: "South Africa", iocCode: "RSA" },
  { code: "ER", nameDe: "Eritrea", nameEn: "Eritrea", iocCode: "ERI" },
  { code: "KZ", nameDe: "Kasachstan", nameEn: "Kazakhstan", iocCode: "KAZ" },
  { code: "JP", nameDe: "Japan", nameEn: "Japan", iocCode: "JPN" },
  { code: "CN", nameDe: "China", nameEn: "China", iocCode: "CHN" },
  { code: "KR", nameDe: "Südkorea", nameEn: "South Korea", iocCode: "KOR" },
  { code: "TW", nameDe: "Taiwan", nameEn: "Taiwan", iocCode: "TPE" },
  { code: "HU", nameDe: "Ungarn", nameEn: "Hungary", iocCode: "HUN" },
  { code: "RO", nameDe: "Rumänien", nameEn: "Romania", iocCode: "ROU" },
  { code: "HR", nameDe: "Kroatien", nameEn: "Croatia", iocCode: "CRO" },
  { code: "RS", nameDe: "Serbien", nameEn: "Serbia", iocCode: "SRB" },
  { code: "GR", nameDe: "Griechenland", nameEn: "Greece", iocCode: "GRE" },
  { code: "TR", nameDe: "Türkei", nameEn: "Turkey", iocCode: "TUR" },
  { code: "AE", nameDe: "Vereinigte Arabische Emirate", nameEn: "United Arab Emirates", iocCode: "UAE" },
  { code: "SA", nameDe: "Saudi-Arabien", nameEn: "Saudi Arabia", iocCode: "KSA" },
  { code: "OM", nameDe: "Oman", nameEn: "Oman", iocCode: "OMA" },
  { code: "BH", nameDe: "Bahrain", nameEn: "Bahrain", iocCode: "BRN" },
  { code: "QA", nameDe: "Katar", nameEn: "Qatar", iocCode: "QAT" },
  { code: "AR", nameDe: "Argentinien", nameEn: "Argentina", iocCode: "ARG" },
  { code: "BR", nameDe: "Brasilien", nameEn: "Brazil", iocCode: "BRA" },
  { code: "MX", nameDe: "Mexiko", nameEn: "Mexico", iocCode: "MEX" },
  { code: "CL", nameDe: "Chile", nameEn: "Chile", iocCode: "CHI" },
  { code: "VE", nameDe: "Venezuela", nameEn: "Venezuela", iocCode: "VEN" },
  { code: "UY", nameDe: "Uruguay", nameEn: "Uruguay", iocCode: "URU" },
  { code: "EE", nameDe: "Estland", nameEn: "Estonia", iocCode: "EST" },
  { code: "LV", nameDe: "Lettland", nameEn: "Latvia", iocCode: "LAT" },
  { code: "LT", nameDe: "Litauen", nameEn: "Lithuania", iocCode: "LTU" },
  { code: "BG", nameDe: "Bulgarien", nameEn: "Bulgaria", iocCode: "BUL" },
  { code: "UA", nameDe: "Ukraine", nameEn: "Ukraine", iocCode: "UKR" },
  { code: "RU", nameDe: "Russland", nameEn: "Russia", iocCode: "RUS" },
  { code: "IL", nameDe: "Israel", nameEn: "Israel", iocCode: "ISR" },
  { code: "RW", nameDe: "Ruanda", nameEn: "Rwanda", iocCode: "RWA" },
  { code: "ET", nameDe: "Äthiopien", nameEn: "Ethiopia", iocCode: "ETH" },
  { code: "MA", nameDe: "Marokko", nameEn: "Morocco", iocCode: "MAR" },
  { code: "DZ", nameDe: "Algerien", nameEn: "Algeria", iocCode: "ALG" },
  { code: "MY", nameDe: "Malaysia", nameEn: "Malaysia", iocCode: "MAS" },
  { code: "TH", nameDe: "Thailand", nameEn: "Thailand", iocCode: "THA" },
  { code: "ID", nameDe: "Indonesien", nameEn: "Indonesia", iocCode: "INA" },
  { code: "AD", nameDe: "Andorra", nameEn: "Andorra", iocCode: "AND" },
  { code: "MC", nameDe: "Monaco", nameEn: "Monaco", iocCode: "MON" },
  { code: "SM", nameDe: "San Marino", nameEn: "San Marino", iocCode: "SMR" },
  { code: "IS", nameDe: "Island", nameEn: "Iceland", iocCode: "ISL" },
  { code: "CY", nameDe: "Zypern", nameEn: "Cyprus", iocCode: "CYP" },
  { code: "MT", nameDe: "Malta", nameEn: "Malta", iocCode: "MLT" },
  { code: "CR", nameDe: "Costa Rica", nameEn: "Costa Rica", iocCode: "CRC" },
  { code: "GT", nameDe: "Guatemala", nameEn: "Guatemala", iocCode: "GUA" },
  { code: "PA", nameDe: "Panama", nameEn: "Panama", iocCode: "PAN" },
  { code: "MU", nameDe: "Mauritius", nameEn: "Mauritius", iocCode: "MRI" },
  { code: "NA", nameDe: "Namibia", nameEn: "Namibia", iocCode: "NAM" },
  { code: "UZ", nameDe: "Usbekistan", nameEn: "Uzbekistan", iocCode: "UZB" },
  { code: "EU", nameDe: "Europa", nameEn: "Europe", flag: "🇪🇺" },
  { code: "INT", nameDe: "International", nameEn: "International", flag: "🌍" },
];

export const COUNTRIES: Record<string, CountryInfo> = Object.fromEntries(
  COUNTRY_LIST.map((item) => [
    item.code,
    {
      ...item,
      flag: item.flag ?? isoToFlagEmoji(item.code),
    },
  ])
);

export const IOC_TO_ISO2: Record<string, string> = {
  ...Object.fromEntries(
    COUNTRY_LIST.filter((c) => Boolean(c.iocCode)).map((c) => [
      c.iocCode as string,
      c.code,
    ])
  ),
  // Additional common cycling aliases
  UK: "GB",
  ENG: "GB",
  SCO: "GB",
  WAL: "GB",
  DEU: "DE",
  NLD: "NL",
  CHE: "CH",
  DNK: "DK",
  SVN: "SI",
  PRT: "PT",
  ZAF: "ZA",
  ARE: "AE",
  SAU: "SA",
  OMN: "OM",
  HRV: "HR",
  GRC: "GR",
  BGR: "BG",
  LVA: "LV",
  MYS: "MY",
  IDN: "ID",
  URY: "UY",
  CHL: "CL",
  CRI: "CR",
  GTM: "GT",
  DZA: "DZ",
  MAR: "MA",
};

/**
 * Normalizes ISO-2, ISO-3, or UCI/IOC 3-letter country codes to uppercase ISO-2 (or "INT").
 */
export function normalizeCountryCode(
  code: string | null | undefined
): string | null {
  if (!code) return null;
  const cleaned = code.trim().toUpperCase();
  if (!cleaned) return null;
  if (cleaned === "INT" || cleaned === "WORLD" || cleaned === "GLOBAL") {
    return "INT";
  }
  if (IOC_TO_ISO2[cleaned]) {
    return IOC_TO_ISO2[cleaned];
  }
  if (/^[A-Z]{2}$/.test(cleaned)) {
    return cleaned;
  }
  return cleaned.slice(0, 3);
}

export function getCountryInfo(
  code: string | null | undefined
): CountryInfo | null {
  const normalized = normalizeCountryCode(code);
  if (!normalized) return null;
  if (COUNTRIES[normalized]) {
    return COUNTRIES[normalized];
  }
  if (/^[A-Z]{2}$/.test(normalized)) {
    return {
      code: normalized,
      nameDe: normalized,
      nameEn: normalized,
      flag: isoToFlagEmoji(normalized),
    };
  }
  return null;
}

export function getCountryName(
  code: string | null | undefined,
  lang: Language = "de"
): string {
  const info = getCountryInfo(code);
  if (!info) return code?.trim() || "";
  return lang === "en" ? info.nameEn : info.nameDe;
}

export function getCountryFlag(code: string | null | undefined): string {
  const info = getCountryInfo(code);
  if (info) return info.flag;
  return "🏳️";
}

export const POPULAR_TV_COUNTRIES: readonly string[] = [
  "DE",
  "AT",
  "CH",
  "BE",
  "NL",
  "FR",
  "GB",
  "IT",
  "ES",
  "US",
  "DK",
  "NO",
  "AU",
  "INT",
];

// ---------------------------------------------------------------------------
// UCI class metadata & badge tokens
// ---------------------------------------------------------------------------

export function getUciClassMeta(
  uciClass: string | null | undefined
): UciClassMeta {
  const raw = (uciClass || "").trim();
  const upper = raw.toUpperCase();

  if (!raw) {
    return {
      code: "—",
      label: "—",
      labelDe: "Sonstige",
      labelEn: "Other",
      tier: "other",
      colorClass: "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/25",
      badgeVariant: "slate",
    };
  }

  if (
    upper.includes("UWT") ||
    upper === "WT" ||
    upper === "1.UWT" ||
    upper === "2.UWT"
  ) {
    return {
      code: raw,
      label: raw,
      labelDe: "UCI WorldTour",
      labelEn: "UCI WorldTour",
      tier: "worldtour",
      colorClass:
        "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
      badgeVariant: "gold",
    };
  }

  if (upper.includes("WWT") || upper === "1.WWT" || upper === "2.WWT") {
    return {
      code: raw,
      label: raw,
      labelDe: "UCI Women's WorldTour",
      labelEn: "UCI Women's WorldTour",
      tier: "womens-worldtour",
      colorClass:
        "bg-purple-500/15 text-purple-700 dark:text-purple-300 border-purple-500/30",
      badgeVariant: "purple",
    };
  }

  if (
    upper === "WC" ||
    upper === "CM" ||
    upper === "CC" ||
    upper === "NC" ||
    upper === "CN" ||
    upper === "OLY" ||
    upper.startsWith("WC ") ||
    upper.startsWith("NC ") ||
    upper.startsWith("CC ")
  ) {
    const isWorld = upper.startsWith("WC") || upper === "CM" || upper === "OLY";
    return {
      code: raw,
      label: raw,
      labelDe: isWorld ? "Weltmeisterschaft" : "Meisterschaft",
      labelEn: isWorld ? "World Championships" : "Championships",
      tier: "championship",
      colorClass:
        "bg-rose-500/15 text-rose-700 dark:text-rose-300 border-rose-500/30",
      badgeVariant: "rose",
    };
  }

  if (upper === "CDM" || upper === "CX-WC" || upper.includes("WORLD CUP")) {
    return {
      code: raw,
      label: raw,
      labelDe: "UCI Cyclocross Weltcup",
      labelEn: "UCI Cyclocross World Cup",
      tier: "cx-wc",
      colorClass:
        "bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30",
      badgeVariant: "gold",
    };
  }

  if (upper.includes("PRO") || upper === "PRT") {
    return {
      code: raw,
      label: raw,
      labelDe: "UCI ProSeries",
      labelEn: "UCI ProSeries",
      tier: "pro",
      colorClass:
        "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
      badgeVariant: "blue",
    };
  }

  if (upper === "C1" || upper === "CX-C1") {
    return {
      code: raw,
      label: raw,
      labelDe: "Cyclocross C1",
      labelEn: "Cyclocross C1",
      tier: "cx-c1",
      colorClass:
        "bg-blue-500/15 text-blue-700 dark:text-blue-300 border-blue-500/30",
      badgeVariant: "blue",
    };
  }

  if (upper === "C2" || upper === "CX-C2") {
    return {
      code: raw,
      label: raw,
      labelDe: "Cyclocross C2",
      labelEn: "Cyclocross C2",
      tier: "cx-c2",
      colorClass:
        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      badgeVariant: "emerald",
    };
  }

  if (
    upper.includes("NCUP") ||
    upper.includes("MJ") ||
    upper.includes("WJ") ||
    upper.endsWith("U") ||
    upper.includes("U23") ||
    upper.includes("JUN")
  ) {
    return {
      code: raw,
      label: raw,
      labelDe: "Nachwuchs / U23 / Junioren",
      labelEn: "Youth / U23 / Junior",
      tier: "youth",
      colorClass:
        "bg-amber-600/15 text-amber-800 dark:text-amber-200 border-amber-600/25",
      badgeVariant: "amber",
    };
  }

  if (upper === "1.1" || upper === "2.1" || upper === "1.1W" || upper === "2.1W") {
    return {
      code: raw,
      label: raw,
      labelDe: "UCI Klasse 1",
      labelEn: "UCI Class 1",
      tier: "class1",
      colorClass:
        "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border-emerald-500/30",
      badgeVariant: "emerald",
    };
  }

  if (upper === "1.2" || upper === "2.2" || upper === "CT") {
    return {
      code: raw,
      label: raw,
      labelDe: "UCI Klasse 2",
      labelEn: "UCI Class 2",
      tier: "class2",
      colorClass:
        "bg-slate-500/15 text-slate-700 dark:text-slate-300 border-slate-500/30",
      badgeVariant: "slate",
    };
  }

  return {
    code: raw,
    label: raw,
    labelDe: raw,
    labelEn: raw,
    tier: "other",
    colorClass:
      "bg-slate-500/15 text-slate-600 dark:text-slate-300 border-slate-500/25",
    badgeVariant: "slate",
  };
}

// ---------------------------------------------------------------------------
// Date, Timezone & Countdown Formatting
// ---------------------------------------------------------------------------

export const DEFAULT_TIMEZONE = "Europe/Berlin";

function safeTimezone(timezone?: string): string {
  const tz = timezone || DEFAULT_TIMEZONE;
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return tz;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

/**
 * Returns today's calendar date as YYYY-MM-DD in the given IANA timezone.
 */
export function getTodayIso(
  timezone: string = DEFAULT_TIMEZONE,
  now: Date = new Date()
): string {
  const tz = safeTimezone(timezone);
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);

  const year = parts.find((p) => p.type === "year")?.value ?? "1970";
  const month = parts.find((p) => p.type === "month")?.value ?? "01";
  const day = parts.find((p) => p.type === "day")?.value ?? "01";
  return `${year}-${month}-${day}`;
}

/**
 * Adds (or subtracts) calendar days to a YYYY-MM-DD date string safely in UTC.
 */
export function addDaysIso(isoDate: string, days: number): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const dt = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))
  );
  dt.setUTCDate(dt.getUTCDate() + days);
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function parseDateInput(input: string): Date | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  if (/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    // Use midday UTC so timezone conversions don't shift calendar-only dates
    const d = new Date(`${trimmed}T12:00:00Z`);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const d = new Date(trimmed);
  return Number.isNaN(d.getTime()) ? null : d;
}

export function formatDate(
  isoDate: string | null | undefined,
  lang: Language = "de",
  options?: {
    includeWeekday?: boolean;
    includeYear?: boolean;
    timezone?: string;
    shortMonth?: boolean;
  }
): string {
  if (!isoDate) return "—";
  const dt = parseDateInput(isoDate);
  if (!dt) return isoDate;

  const locale = lang === "en" ? "en-GB" : "de-DE";
  const isDateOnly = /^\d{4}-\d{2}-\d{2}$/.test(isoDate.trim());
  const fmtOptions: Intl.DateTimeFormatOptions = {
    timeZone: isDateOnly ? "UTC" : safeTimezone(options?.timezone),
    day: "2-digit",
    month: options?.shortMonth === false ? "long" : "short",
    ...(options?.includeYear !== false ? { year: "numeric" } : {}),
    ...(options?.includeWeekday ? { weekday: "short" } : {}),
  };

  return new Intl.DateTimeFormat(locale, fmtOptions).format(dt);
}

export function formatDateRange(
  startDate: string | null | undefined,
  endDate: string | null | undefined,
  lang: Language = "de"
): string {
  if (!startDate) return "—";
  if (!endDate || startDate === endDate) {
    return formatDate(startDate, lang, { includeYear: true });
  }
  const startYear = startDate.slice(0, 4);
  const endYear = endDate.slice(0, 4);
  const sameYear = startYear === endYear;
  const left = formatDate(startDate, lang, { includeYear: !sameYear });
  const right = formatDate(endDate, lang, { includeYear: true });
  return `${left} – ${right}`;
}

export function formatTime(
  isoDateTimeOrTime: string | null | undefined,
  timezone: string = DEFAULT_TIMEZONE,
  lang: Language = "de"
): string {
  if (!isoDateTimeOrTime) return "—";
  const trimmed = isoDateTimeOrTime.trim();
  // Plain HH:mm or HH:mm:ss string
  if (/^\d{1,2}:\d{2}(:\d{2})?$/.test(trimmed)) {
    const [h, m] = trimmed.split(":");
    return `${h.padStart(2, "0")}:${m}`;
  }

  const dt = new Date(trimmed);
  if (Number.isNaN(dt.getTime())) return trimmed;

  const locale = lang === "en" ? "en-GB" : "de-DE";
  return new Intl.DateTimeFormat(locale, {
    timeZone: safeTimezone(timezone),
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
}

export function formatDateTime(
  isoDateTime: string | null | undefined,
  timezone: string = DEFAULT_TIMEZONE,
  lang: Language = "de"
): string {
  if (!isoDateTime) return "—";
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) return isoDateTime;
  const locale = lang === "en" ? "en-GB" : "de-DE";
  return new Intl.DateTimeFormat(locale, {
    timeZone: safeTimezone(timezone),
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).format(dt);
}

export function formatRelativeTime(
  isoDateTime: string | null | undefined,
  lang: Language = "de",
  nowMs: number = Date.now()
): string {
  if (!isoDateTime) return "—";
  const dt = new Date(isoDateTime);
  if (Number.isNaN(dt.getTime())) return isoDateTime;

  const diffSec = Math.round((dt.getTime() - nowMs) / 1000);
  const absSec = Math.abs(diffSec);
  const isPast = diffSec < 0;

  if (absSec < 45) {
    return lang === "en" ? "just now" : "gerade eben";
  }
  const mins = Math.round(absSec / 60);
  if (mins < 60) {
    if (lang === "en") return isPast ? `${mins}m ago` : `in ${mins}m`;
    return isPast ? `vor ${mins} Min.` : `in ${mins} Min.`;
  }
  const hours = Math.round(absSec / 3600);
  if (hours < 48) {
    if (lang === "en") return isPast ? `${hours}h ago` : `in ${hours}h`;
    return isPast ? `vor ${hours} Std.` : `in ${hours} Std.`;
  }
  const days = Math.round(absSec / 86400);
  if (lang === "en") return isPast ? `${days}d ago` : `in ${days}d`;
  return isPast
    ? `vor ${days} ${days === 1 ? "Tag" : "Tagen"}`
    : `in ${days} ${days === 1 ? "Tag" : "Tagen"}`;
}

export interface CountdownInfo {
  label: string;
  isPast: boolean;
  isLiveWindow: boolean;
  diffMs: number;
}

export function formatCountdown(
  targetIsoUtc: string | null | undefined,
  lang: Language = "de",
  nowMs: number = Date.now()
): CountdownInfo {
  if (!targetIsoUtc) {
    return { label: "—", isPast: false, isLiveWindow: false, diffMs: 0 };
  }
  const dt = new Date(targetIsoUtc);
  if (Number.isNaN(dt.getTime())) {
    return { label: "—", isPast: false, isLiveWindow: false, diffMs: 0 };
  }

  const diffMs = dt.getTime() - nowMs;
  const isPast = diffMs <= 0;
  // Consider started within last 6 hours as a potential live window
  const isLiveWindow = diffMs <= 0 && Math.abs(diffMs) <= 6 * 3600 * 1000;

  const absMinutes = Math.floor(Math.abs(diffMs) / 60000);
  const days = Math.floor(absMinutes / (60 * 24));
  const hours = Math.floor((absMinutes % (60 * 24)) / 60);
  const minutes = absMinutes % 60;

  let span: string;
  if (days > 0) {
    span = lang === "en" ? `${days}d ${hours}h` : `${days}T ${hours} Std.`;
  } else if (hours > 0) {
    span = lang === "en" ? `${hours}h ${minutes}m` : `${hours} Std. ${minutes} Min.`;
  } else {
    span = lang === "en" ? `${minutes}m` : `${minutes} Min.`;
  }

  if (isPast) {
    return {
      label: lang === "en" ? `Started ${span} ago` : `Vor ${span} gestartet`,
      isPast: true,
      isLiveWindow,
      diffMs,
    };
  }
  return {
    label: lang === "en" ? `in ${span}` : `in ${span}`,
    isPast: false,
    isLiveWindow: false,
    diffMs,
  };
}

// ---------------------------------------------------------------------------
// Cycling-specific numeric formatters
// ---------------------------------------------------------------------------

export function formatNumber(
  value: number | null | undefined,
  lang: Language = "de",
  maxFractionDigits: number = 0
): string {
  if (value === null || value === undefined || Number.isNaN(value)) return "—";
  const locale = lang === "en" ? "en-US" : "de-DE";
  return new Intl.NumberFormat(locale, {
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

export function formatDistance(
  km: number | null | undefined,
  lang: Language = "de"
): string {
  if (km === null || km === undefined || Number.isNaN(km)) return "—";
  const hasDecimals = Math.abs(km % 1) > 0.01;
  return `${formatNumber(km, lang, hasDecimals ? 1 : 0)} km`;
}

export function formatElevation(
  meters: number | null | undefined,
  lang: Language = "de"
): string {
  if (meters === null || meters === undefined || Number.isNaN(meters)) {
    return "—";
  }
  const unit = lang === "en" ? "m" : "Hm";
  return `${formatNumber(Math.round(meters), lang, 0)} ${unit}`;
}

export function formatGapSeconds(seconds: number | null | undefined): string {
  if (seconds === null || seconds === undefined || Number.isNaN(seconds)) {
    return "—";
  }
  if (seconds === 0) return "s.t.";
  const abs = Math.abs(Math.round(seconds));
  const h = Math.floor(abs / 3600);
  const m = Math.floor((abs % 3600) / 60);
  const s = abs % 60;
  const sign = seconds > 0 ? "+" : "-";
  if (h > 0) {
    return `${sign}${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${sign}${m}:${String(s).padStart(2, "0")}`;
}

export function formatPoints(
  points: number | null | undefined,
  lang: Language = "de"
): string {
  if (points === null || points === undefined || Number.isNaN(points)) {
    return "—";
  }
  const hasDecimals = Math.abs(points % 1) > 0.001;
  return formatNumber(points, lang, hasDecimals ? 1 : 0);
}

export function formatDurationMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || Number.isNaN(ms)) return "—";
  if (ms < 1000) return `${Math.round(ms)} ms`;
  const secs = ms / 1000;
  if (secs < 60) return `${secs.toFixed(1)} s`;
  const mins = Math.floor(secs / 60);
  const remSecs = Math.round(secs % 60);
  return `${mins}m ${remSecs}s`;
}

export function calculateAge(
  birthDate: string | null | undefined,
  refDate: Date = new Date()
): number | null {
  if (!birthDate) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(birthDate.trim());
  if (!match) return null;
  const year = Number(match[1]);
  const month = Number(match[2]) - 1;
  const day = Number(match[3]);
  let age = refDate.getUTCFullYear() - year;
  const mDiff = refDate.getUTCMonth() - month;
  if (mDiff < 0 || (mDiff === 0 && refDate.getUTCDate() < day)) {
    age -= 1;
  }
  return age >= 0 && age < 120 ? age : null;
}
