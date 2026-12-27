import { describe, expect, it } from "vitest";
import {
  addDaysIso,
  calculateAge,
  formatCountdown,
  formatDate,
  formatDateRange,
  formatDistance,
  formatDurationMs,
  formatElevation,
  formatGapSeconds,
  formatRelativeTime,
  formatTime,
  getCountryFlag,
  getCountryInfo,
  getCountryName,
  getTodayIso,
  getUciClassMeta,
  isoToFlagEmoji,
  normalizeCountryCode,
  safeJsonParse,
  toSlug,
} from "@/lib/format";
import {
  createTranslator,
  DEFAULT_LANGUAGE,
  getTranslations,
  interpolate,
  isValidLanguage,
  normalizeLanguage,
  SUPPORTED_LANGUAGES,
  t,
} from "@/lib/i18n";
import { deTranslations, enTranslations } from "@/lib/i18n/translations";

function flattenTranslationEntries(
  obj: Record<string, unknown>,
  prefix = ""
): Array<[string, string]> {
  const entries: Array<[string, string]> = [];
  for (const [key, value] of Object.entries(obj)) {
    const fullKey = prefix ? `${prefix}.${key}` : key;
    if (typeof value === "string") {
      entries.push([fullKey, value]);
    } else if (value && typeof value === "object" && !Array.isArray(value)) {
      entries.push(
        ...flattenTranslationEntries(value as Record<string, unknown>, fullKey)
      );
    }
  }
  return entries.sort(([a], [b]) => a.localeCompare(b));
}

function extractPlaceholders(template: string): string[] {
  const matches = template.match(/\{(\w+)\}/g) ?? [];
  return Array.from(new Set(matches)).sort();
}

describe("toSlug & safeJsonParse", () => {
  it("converts diacritics, German ß, Nordic/Polish letters, and punctuation into clean ASCII slugs", () => {
    expect(toSlug("Tadej Pogačar")).toBe("tadej-pogacar");
    expect(toSlug("Tour de France 2026")).toBe("tour-de-france-2026");
    expect(toSlug("Große Straße & Kopfsteinpflaster!")).toBe(
      "grosse-strasse-kopfsteinpflaster"
    );
    expect(toSlug("Søren Kragh Andersen")).toBe("soren-kragh-andersen");
    expect(toSlug("Łukasz Wiśniowski")).toBe("lukasz-wisniowski");
    expect(toSlug("  ---Paris---Roubaix---  ")).toBe("paris-roubaix");
    expect(toSlug("")).toBe("");
  });

  it("safely parses valid JSON and falls back on malformed/empty input", () => {
    expect(safeJsonParse<{ a: number }>('{"a":1}', { a: 0 })).toEqual({ a: 1 });
    expect(safeJsonParse<string[]>("not-json", ["fallback"])).toEqual([
      "fallback",
    ]);
    expect(safeJsonParse<string[]>(null, [])).toEqual([]);
  });
});

describe("Country normalization, metadata & flags", () => {
  it("normalizes ISO-2, IOC 3-letter, ISO-3, and global codes", () => {
    expect(normalizeCountryCode("SLO")).toBe("SI");
    expect(normalizeCountryCode("GER")).toBe("DE");
    expect(normalizeCountryCode("NED")).toBe("NL");
    expect(normalizeCountryCode("SUI")).toBe("CH");
    expect(normalizeCountryCode("DEN")).toBe("DK");
    expect(normalizeCountryCode("RSA")).toBe("ZA");
    expect(normalizeCountryCode("GBR")).toBe("GB");
    expect(normalizeCountryCode("AUT")).toBe("AT");
    expect(normalizeCountryCode("UK")).toBe("GB");
    expect(normalizeCountryCode("deu")).toBe("DE");
    expect(normalizeCountryCode("svn")).toBe("SI");
    expect(normalizeCountryCode("de")).toBe("DE");
    expect(normalizeCountryCode(" be ")).toBe("BE");
    expect(normalizeCountryCode("INT")).toBe("INT");
    expect(normalizeCountryCode("world")).toBe("INT");
    expect(normalizeCountryCode("global")).toBe("INT");
    expect(normalizeCountryCode(null)).toBeNull();
    expect(normalizeCountryCode("   ")).toBeNull();
  });

  it("resolves localized names and flag emojis for known and fallback codes", () => {
    expect(getCountryName("SLO", "de")).toBe("Slowenien");
    expect(getCountryName("SLO", "en")).toBe("Slovenia");
    expect(getCountryName("GER", "de")).toBe("Deutschland");
    expect(getCountryName("GER", "en")).toBe("Germany");
    expect(getCountryName("SUI", "en")).toBe("Switzerland");

    expect(getCountryFlag("DE")).toBe("🇩🇪");
    expect(getCountryFlag("INT")).toBe("🌍");
    expect(getCountryFlag("EU")).toBe("🇪🇺");
    expect(isoToFlagEmoji("INVALID")).toBe("🏳️");

    const info = getCountryInfo("NED");
    expect(info).not.toBeNull();
    expect(info?.code).toBe("NL");
    expect(info?.iocCode).toBe("NED");
  });
});

describe("UCI class badge metadata", () => {
  it("classifies WorldTour, Women's WorldTour, ProSeries, CX, Championships, Youth, Class 1/2, and fallbacks", () => {
    expect(getUciClassMeta("1.UWT")).toMatchObject({
      tier: "worldtour",
      badgeVariant: "gold",
    });
    expect(getUciClassMeta("2.UWT")).toMatchObject({
      tier: "worldtour",
      badgeVariant: "gold",
    });
    expect(getUciClassMeta("1.WWT")).toMatchObject({
      tier: "womens-worldtour",
      badgeVariant: "purple",
    });
    expect(getUciClassMeta("2.Pro")).toMatchObject({
      tier: "pro",
      badgeVariant: "blue",
    });
    expect(getUciClassMeta("CDM")).toMatchObject({
      tier: "cx-wc",
      badgeVariant: "gold",
    });
    expect(getUciClassMeta("C1")).toMatchObject({
      tier: "cx-c1",
      badgeVariant: "blue",
    });
    expect(getUciClassMeta("C2")).toMatchObject({
      tier: "cx-c2",
      badgeVariant: "emerald",
    });
    expect(getUciClassMeta("WC")).toMatchObject({
      tier: "championship",
      badgeVariant: "rose",
      labelDe: "Weltmeisterschaft",
      labelEn: "World Championships",
    });
    expect(getUciClassMeta("NC")).toMatchObject({
      tier: "championship",
      labelDe: "Meisterschaft",
    });
    expect(getUciClassMeta("2.Ncup")).toMatchObject({
      tier: "youth",
      badgeVariant: "amber",
    });
    expect(getUciClassMeta("1.1")).toMatchObject({
      tier: "class1",
      badgeVariant: "emerald",
    });
    expect(getUciClassMeta("2.2")).toMatchObject({
      tier: "class2",
      badgeVariant: "slate",
    });
    expect(getUciClassMeta(null)).toMatchObject({
      code: "—",
      tier: "other",
      badgeVariant: "slate",
    });
  });
});

describe("Timezone, date, countdown, and cycling numeric formatting", () => {
  it("formats UTC timestamps accurately across IANA timezones and falls back safely on invalid timezones", () => {
    // Summer CEST (UTC+2) vs EDT (UTC-4) vs UTC
    expect(formatTime("2026-07-15T12:00:00Z", "Europe/Berlin", "de")).toBe(
      "14:00"
    );
    expect(formatTime("2026-07-15T12:00:00Z", "America/New_York", "en")).toBe(
      "08:00"
    );
    expect(formatTime("2026-07-15T12:00:00Z", "UTC", "en")).toBe("12:00");

    // Winter CET (UTC+1)
    expect(formatTime("2026-01-15T12:00:00Z", "Europe/Berlin", "de")).toBe(
      "13:00"
    );

    // Invalid timezone falls back gracefully to Europe/Berlin
    expect(formatTime("2026-07-15T12:00:00Z", "Invalid/Zone", "de")).toBe(
      "14:00"
    );

    // Plain HH:mm passthrough & null placeholder
    expect(formatTime("9:05")).toBe("09:05");
    expect(formatTime(null)).toBe("—");
  });

  it("handles timezone-aware day boundaries and ISO date arithmetic", () => {
    const lateUtc = new Date("2026-07-15T23:30:00Z");
    expect(getTodayIso("Europe/Berlin", lateUtc)).toBe("2026-07-16");
    expect(getTodayIso("America/New_York", lateUtc)).toBe("2026-07-15");

    expect(addDaysIso("2026-01-31", 1)).toBe("2026-02-01");
    expect(addDaysIso("2024-02-28", 1)).toBe("2024-02-29"); // leap year
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDaysIso("2026-01-01", -1)).toBe("2025-12-31");

    expect(formatDate(null)).toBe("—");
    expect(formatDateRange("2026-07-04", "2026-07-04", "en")).toContain("2026");
    expect(formatDateRange("2026-07-04", "2026-07-26", "de")).toContain("–");
  });

  it("computes future, live-window, past, and invalid countdowns in DE and EN", () => {
    const nowMs = Date.parse("2026-07-15T12:00:00Z");

    // 2 days 3 hours ahead
    const futureDays = formatCountdown("2026-07-17T15:00:00Z", "de", nowMs);
    expect(futureDays).toMatchObject({
      label: "in 2T 3 Std.",
      isPast: false,
      isLiveWindow: false,
    });

    const futureHoursEn = formatCountdown("2026-07-15T14:30:00Z", "en", nowMs);
    expect(futureHoursEn).toMatchObject({
      label: "in 2h 30m",
      isPast: false,
      isLiveWindow: false,
    });

    // Started 90 minutes ago -> inside 6-hour live window
    const liveDe = formatCountdown("2026-07-15T10:30:00Z", "de", nowMs);
    expect(liveDe).toMatchObject({
      label: "Vor 1 Std. 30 Min. gestartet",
      isPast: true,
      isLiveWindow: true,
    });

    const liveEn = formatCountdown("2026-07-15T10:30:00Z", "en", nowMs);
    expect(liveEn).toMatchObject({
      label: "Started 1h 30m ago",
      isPast: true,
      isLiveWindow: true,
    });

    // Started 8 hours ago -> outside live window
    const oldPast = formatCountdown("2026-07-15T04:00:00Z", "en", nowMs);
    expect(oldPast.isPast).toBe(true);
    expect(oldPast.isLiveWindow).toBe(false);

    // Invalid / null
    expect(formatCountdown(null, "de", nowMs)).toEqual({
      label: "—",
      isPast: false,
      isLiveWindow: false,
      diffMs: 0,
    });
    expect(formatCountdown("not-a-date", "en", nowMs).label).toBe("—");

    // Relative time check
    expect(formatRelativeTime("2026-07-15T11:59:40Z", "de", nowMs)).toBe(
      "gerade eben"
    );
    expect(formatRelativeTime("2026-07-15T11:50:00Z", "en", nowMs)).toBe(
      "10m ago"
    );
  });

  it("formats distances, elevations, time gaps, durations, and rider age", () => {
    expect(formatDistance(185, "de")).toBe("185 km");
    expect(formatDistance(185.4, "en")).toBe("185.4 km");
    expect(formatElevation(3120, "de")).toBe("3.120 Hm");
    expect(formatElevation(3120, "en")).toBe("3,120 m");
    expect(formatGapSeconds(0)).toBe("s.t.");
    expect(formatGapSeconds(75)).toBe("+1:15");
    expect(formatGapSeconds(3665)).toBe("+1:01:05");
    expect(formatDurationMs(450)).toBe("450 ms");
    expect(formatDurationMs(2400)).toBe("2.4 s");
    expect(formatDurationMs(125000)).toBe("2m 5s");
    expect(
      calculateAge("1998-09-21", new Date("2026-07-15T00:00:00Z"))
    ).toBe(27);
    expect(
      calculateAge("1998-09-21", new Date("2026-09-21T00:00:00Z"))
    ).toBe(28);
  });
});

describe("i18n translation parity & translator utilities", () => {
  it("has 100% key parity, non-empty strings, and matching placeholders between DE and EN", () => {
    const deEntries = flattenTranslationEntries(
      deTranslations as unknown as Record<string, unknown>
    );
    const enEntries = flattenTranslationEntries(
      enTranslations as unknown as Record<string, unknown>
    );

    const deKeys = deEntries.map(([k]) => k);
    const enKeys = enEntries.map(([k]) => k);

    expect(deKeys.length).toBeGreaterThan(100);
    expect(enKeys).toEqual(deKeys);

    const enMap = new Map(enEntries);
    for (const [key, deVal] of deEntries) {
      const enVal = enMap.get(key);
      expect(deVal.trim().length, `DE key "${key}" must not be empty`).toBeGreaterThan(0);
      expect(enVal?.trim().length, `EN key "${key}" must not be empty`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(enVal ?? ""),
        `Placeholder mismatch on key "${key}"`
      ).toEqual(extractPlaceholders(deVal));
    }
  });

  it("resolves keys, interpolates parameters, normalizes languages, and falls back gracefully", () => {
    expect(DEFAULT_LANGUAGE).toBe("de");
    expect(SUPPORTED_LANGUAGES).toEqual(["de", "en"]);
    expect(isValidLanguage("de")).toBe(true);
    expect(isValidLanguage("en")).toBe(true);
    expect(isValidLanguage("fr")).toBe(false);

    expect(normalizeLanguage("en-US")).toBe("en");
    expect(normalizeLanguage("de-AT")).toBe("de");
    expect(normalizeLanguage("es")).toBe("de");
    expect(normalizeLanguage(undefined)).toBe("de");

    expect(t("de", "common.resultsCount", { count: 42 })).toBe("42 Einträge");
    expect(t("en", "common.resultsCount", { count: 42 })).toBe("42 entries");

    const tr = createTranslator("en");
    expect(tr("dashboard.tvForCountry", { country: "Germany" })).toBe(
      "TV schedule for Germany"
    );
    expect(tr("non.existent.key")).toBe("non.existent.key");

    expect(interpolate("Hello {name}, {missing}", { name: "World" })).toBe(
      "Hello World, {missing}"
    );
    expect(getTranslations("en").nav.dashboard).toBe("Dashboard");
  });
});
