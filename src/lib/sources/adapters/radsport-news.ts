import * as cheerio from "cheerio";
import { and, eq, gte, lte } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import { races, type RaceRow } from "@/db/schema";
import {
  addDaysIso,
  getTodayIso,
  safeJsonParse,
  toSlug,
} from "@/lib/format";
import type {
  Gender,
  LiveEventStatus,
  LiveUpdateItem,
  SourceAdapter,
  SourceSyncResult,
  SourceUrlsMap,
  SyncScope,
  TrackerLink,
} from "@/lib/types";
import { fetchText, resolveUrl } from "../http";
import {
  computeRaceNameSimilarity,
  localDateTimeToUtcIso,
  normalizeBroadcasterMeta,
  parseGermanFloat,
  parseHumanDateToIso,
  resolveCountryCode,
  upsertLiveEventNormalized,
  upsertRaceNormalized,
  upsertTvBroadcastsForSource,
  type NormalizedTvBroadcastEntry,
} from "../normalizer";

const RSN_BASE = "https://www.radsport-news.com";

// ---------------------------------------------------------------------------
// 1. DACH TV-Termine (/sport/sporttv.htm)
// ---------------------------------------------------------------------------

export interface ParsedRsnTvItem {
  dateIso: string;
  startTimeUtc: string | null;
  endTimeUtc: string | null;
  broadcaster: string;
  raceName: string;
  notes: string | null;
  countries: string[];
}

const KNOWN_DACH_CHANNELS = [
  "Eurosport 1",
  "Eurosport 2",
  "Eurosport",
  "discovery+",
  "Discovery+",
  "ARD",
  "Das Erste",
  "Sportschau",
  "ZDF",
  "SRF zwei",
  "SRF info",
  "SRF",
  "ORF Sport+",
  "ORF 1",
  "ORF",
  "DAZN",
  "Sport1",
  "ServusTV",
  "MDR",
  "WDR",
  "BR",
  "HR",
  "SWR",
];

/**
 * Pure parser for Radsport-News `/sport/sporttv.htm`.
 * Handles empty off-season `#LayoutContentFrameContentMain` cleanly as 0 items.
 */
export function parseRadsportNewsTvHtml(html: string): ParsedRsnTvItem[] {
  const $ = cheerio.load(html);
  const $main = $("#LayoutContentFrameContentMain").first();
  if ($main.length === 0) return [];

  const mainText = $main.text().replace(/\s+/g, " ").trim();
  if (!mainText || /keine\s+tv-?termine/i.test(mainText)) {
    return [];
  }

  const out: ParsedRsnTvItem[] = [];
  let currentDateIso: string | null = null;

  // Iterate structural text blocks inside #LayoutContentFrameContentMain
  const blocks = $main.find("tr, p, li, div").toArray();
  const seenLines = new Set<string>();

  for (const el of blocks) {
    const $el = $(el);
    // Avoid double-parsing container divs that hold child blocks
    if (
      el.tagName?.toLowerCase() === "div" &&
      $el.find("tr, p, li, div").length > 0
    ) {
      continue;
    }

    const line = $el.text().replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
    if (!line || seenLines.has(line)) continue;
    seenLines.add(line);

    const dateMatch = /\b(\d{1,2})\.(\d{1,2})\.(\d{4})\b/.exec(line);
    if (dateMatch) {
      const iso = parseHumanDateToIso(dateMatch[0]);
      if (iso) currentDateIso = iso;
    }

    if (!currentDateIso) continue;

    // Look for German time pattern like "14:30 - 17:15 Uhr" or "14:30 Uhr"
    const timeRangeMatch =
      /\b(\d{1,2}:\d{2})\s*(?:[-–]\s*(\d{1,2}:\d{2}))?\s*(?:Uhr|h)\b/i.exec(
        line
      );

    // Detect DACH channel name
    const channelFound = KNOWN_DACH_CHANNELS.find((ch) =>
      new RegExp(`\\b${ch.replace("+", "\\+")}\\b`, "i").test(line)
    );
    if (!channelFound && !timeRangeMatch) continue;

    const broadcaster = channelFound ?? "Eurosport";
    const startTimeUtc = timeRangeMatch?.[1]
      ? localDateTimeToUtcIso(currentDateIso, timeRangeMatch[1], "Europe/Berlin")
      : null;
    const endTimeUtc = timeRangeMatch?.[2]
      ? localDateTimeToUtcIso(currentDateIso, timeRangeMatch[2], "Europe/Berlin")
      : null;

    // Derive race name by removing date, time, and broadcaster tokens
    const raceName = line
      .replace(/\b\d{1,2}\.\d{1,2}\.\d{4}\b/g, "")
      .replace(
        /\b\d{1,2}:\d{2}\s*(?:[-–]\s*\d{1,2}:\d{2})?\s*(?:Uhr|h)\b/gi,
        ""
      )
      .replace(new RegExp(`\\b${broadcaster.replace("+", "\\+")}\\b`, "gi"), "")
      .replace(/^[,\s:–-]+|[,\s:–-]+$/g, "")
      .trim();

    if (!raceName || raceName.length < 3) continue;

    const meta = normalizeBroadcasterMeta(broadcaster);
    const countries = meta.defaultCountries.filter((c) =>
      ["DE", "AT", "CH"].includes(c)
    );

    out.push({
      dateIso: currentDateIso,
      startTimeUtc,
      endTimeUtc,
      broadcaster: meta.canonicalName,
      raceName,
      notes: line.slice(0, 240),
      countries: countries.length > 0 ? countries : ["DE"],
    });
  }

  return out;
}

async function syncRsnTvSchedule(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  try {
    const url = `${RSN_BASE}/sport/sporttv.htm`;
    const { text: html } = await fetchText(url, { minDelayMs: 400 });
    const items = parseRadsportNewsTvHtml(html);

    // Group by target race/date so upsertTvBroadcastsForSource cleanly replaces per target
    const byTarget = new Map<
      string,
      {
        raceId: number | null;
        date: string;
        raceNameFallback?: string;
        entries: NormalizedTvBroadcastEntry[];
      }
    >();

    for (const item of items) {
      processed++;

      const candidates = database
        .select()
        .from(races)
        .where(
          and(
            lte(races.startDate, addDaysIso(item.dateIso, 2)),
            gte(races.endDate, addDaysIso(item.dateIso, -2))
          )
        )
        .all();

      const matched =
        candidates.find(
          (c) => computeRaceNameSimilarity(item.raceName, c.name) >= 0.6
        ) ?? null;

      const key = matched
        ? `race:${matched.id}:${item.dateIso}`
        : `fallback:${item.raceName.toLowerCase()}:${item.dateIso}`;

      const bucket = byTarget.get(key) ?? {
        raceId: matched?.id ?? null,
        date: item.dateIso,
        raceNameFallback: matched ? undefined : item.raceName,
        entries: [],
      };

      for (const cc of item.countries) {
        const meta = normalizeBroadcasterMeta(item.broadcaster);
        bucket.entries.push({
          raceId: matched?.id ?? null,
          raceNameFallback: matched ? null : item.raceName,
          countryCode: cc,
          broadcaster: meta.canonicalName,
          accessType: meta.accessType,
          startTimeUtc: item.startTimeUtc,
          endTimeUtc: item.endTimeUtc,
          date: item.dateIso,
          streamUrl: meta.streamUrl,
          guideUrl: url,
          notes: item.notes,
        });
      }

      byTarget.set(key, bucket);
    }

    for (const bucket of byTarget.values()) {
      upserted += upsertTvBroadcastsForSource(
        "radsport-news",
        bucket.entries,
        {
          raceId: bucket.raceId,
          date: bucket.date,
          raceNameFallback: bucket.raceNameFallback,
        },
        database
      );
    }
  } catch (error) {
    errors.push(
      `Radsport-News TV: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 2. Live-Ticker Index (/live/live.htm) & Active Ticker Detail
// ---------------------------------------------------------------------------

interface ParsedRsnLiveRace {
  raceName: string;
  countryCode: string | null;
  dateRangeRaw: string;
  tickers: Array<{ label: string; url: string; dateIso: string | null }>;
}

async function fetchRsnTickerCommentary(
  tickerUrl: string,
  fallbackDateIso: string
): Promise<{
  routeSummary: string | null;
  distanceKm: number | null;
  updates: LiveUpdateItem[];
}> {
  const { text: html } = await fetchText(tickerUrl, { minDelayMs: 400 });
  const $ = cheerio.load(html);
  const h2 = $("div.LayoutLiveDetails h2").first().text().replace(/\s+/g, " ").trim();

  let routeSummary: string | null = null;
  let distanceKm: number | null = null;
  if (h2) {
    const distMatch = /\(([\d.,]+)\s*km\)/i.exec(h2);
    if (distMatch) {
      distanceKm = parseGermanFloat(distMatch[1]);
    }
    routeSummary =
      h2
        .replace(/^\d{1,2}\.\d{1,2}\.\d{4}:\s*/, "")
        .replace(/\([\d.,]+\s*km\)/i, "")
        .trim() || null;
  }

  const updates: LiveUpdateItem[] = [];
  $("div.LayoutLiveDetailsTicker > div.LayoutLiveDetailsTickerZeile")
    .slice(0, 20)
    .each((_idx, el) => {
      const kmTime = $(el)
        .find(".LayoutLiveDetailsTickerZeileKm")
        .text()
        .replace(/\s+/g, " ")
        .trim();
      const text = $(el)
        .find(".LayoutLiveDetailsTickerZeileText")
        .text()
        .replace(/\s+/g, " ")
        .trim();
      if (!text) return;

      const tMatch = /(\d{1,2}:\d{2})\s*h/i.exec(kmTime);
      const timeUtc = tMatch
        ? localDateTimeToUtcIso(fallbackDateIso, tMatch[1], "Europe/Berlin")
        : null;

      updates.push({
        timeUtc,
        timeLabel: tMatch ? tMatch[1] : kmTime || null,
        text: text.slice(0, 500),
        type: /sieg|gewinnt|ziel/i.test(text)
          ? "finish"
          : /attacke|angriff/i.test(text)
            ? "attack"
            : /sturz/i.test(text)
              ? "crash"
              : "info",
      });
    });

  return { routeSummary, distanceKm, updates };
}

async function syncRsnLiveTickers(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const todayIso = getTodayIso();

  try {
    const { text: html } = await fetchText(`${RSN_BASE}/live/live.htm`, {
      minDelayMs: 400,
    });
    const $ = cheerio.load(html);

    const parsedRaces: ParsedRsnLiveRace[] = [];

    // 1. Check active/planned ticker banner box
    $("div.LayoutNewsDetailsArchiv a[href]").each((_idx, aEl) => {
      const href = $(aEl).attr("href") ?? "";
      const label = $(aEl).text().replace(/\s+/g, " ").trim();
      if (
        !href ||
        href === "#" ||
        /keine\s+live-?ticker/i.test(label)
      ) {
        return;
      }
      const resolved = resolveUrl(href, RSN_BASE);
      if (resolved) {
        parsedRaces.push({
          raceName: label.replace(/^Live-?Ticker:?\s*/i, "").trim(),
          countryCode: null,
          dateRangeRaw: todayIso,
          tickers: [{ label, url: resolved, dateIso: todayIso }],
        });
      }
    });

    // 2. Parse season ticker archive table (div.LayoutLiveList > table tr)
    $("div.LayoutLiveList > table tr, div.LayoutLiveList table tbody tr").each(
      (_idx, tr) => {
        const tds = $(tr).find("td");
        if (tds.length < 2) return;

        const dateRangeRaw = tds.eq(0).text().replace(/\s+/g, " ").trim();
        const $select = tds.eq(1).find('select[name="Tickerauswahl"]').first();
        if ($select.length === 0) return;

        const raceName = $select
          .find('option[value=""]')
          .first()
          .text()
          .replace(/\s+/g, " ")
          .trim();
        if (!raceName) return;

        const countryRaw = tds
          .eq(2)
          .text()
          .replace(/[()]/g, "")
          .trim();
        const countryCode = resolveCountryCode(countryRaw);

        const tickers: Array<{
          label: string;
          url: string;
          dateIso: string | null;
        }> = [];
        $select.find("option[value]").each((_oIdx, opt) => {
          const val = $(opt).attr("value")?.trim();
          if (!val) return;
          const resolved = resolveUrl(val, RSN_BASE);
          if (!resolved) return;
          const label = $(opt).text().replace(/\s+/g, " ").trim();
          const dMatch = /(\d{1,2}\.\d{1,2}\.\d{4})/.exec(label);
          tickers.push({
            label,
            url: resolved,
            dateIso: dMatch ? parseHumanDateToIso(dMatch[1]) : null,
          });
        });

        if (tickers.length > 0) {
          parsedRaces.push({ raceName, countryCode, dateRangeRaw, tickers });
        }
      }
    );

    // Match races and attach Radsport-News Live-Ticker URLs
    const allRoadRaces = database
      .select()
      .from(races)
      .where(eq(races.discipline, "road"))
      .all();

    for (const item of parsedRaces) {
      processed++;
      const latestTicker = item.tickers[item.tickers.length - 1];
      const targetYear = latestTicker.dateIso
        ? Number(latestTicker.dateIso.slice(0, 4))
        : Number(todayIso.slice(0, 4));

      const matched: RaceRow | undefined = allRoadRaces.find((r) => {
        if (r.season !== targetYear) return false;
        if (item.countryCode && r.countryCode && r.countryCode !== item.countryCode) {
          return false;
        }
        return computeRaceNameSimilarity(item.raceName, r.name) >= 0.65;
      });

      if (matched) {
        const urls = safeJsonParse<SourceUrlsMap>(matched.sourceUrlsJson, {});
        urls.radsportNewsLive = latestTicker.url;

        database
          .update(races)
          .set({
            liveBlogUrl: matched.liveBlogUrl || latestTicker.url,
            sourceUrlsJson: JSON.stringify(urls),
            updatedAt: new Date().toISOString(),
          })
          .where(eq(races.id, matched.id))
          .run();
        upserted++;
      }

      // If any ticker is from today or recent (last 7 days), enrich liveEvents too
      if (
        latestTicker.dateIso &&
        latestTicker.dateIso >= addDaysIso(todayIso, -7) &&
        latestTicker.dateIso <= addDaysIso(todayIso, 1)
      ) {
        let routeSummary: string | null = null;
        let distanceKm: number | null = null;
        let updates: LiveUpdateItem[] = [];

        if (latestTicker.dateIso === todayIso) {
          try {
            const detail = await fetchRsnTickerCommentary(
              latestTicker.url,
              latestTicker.dateIso
            );
            routeSummary = detail.routeSummary;
            distanceKm = detail.distanceKm;
            updates = detail.updates;
          } catch (error) {
            errors.push(
              `Radsport-News ticker detail (${latestTicker.url}): ${error instanceof Error ? error.message : String(error)}`
            );
          }
        }

        const status: LiveEventStatus =
          latestTicker.dateIso === todayIso ? "live" : "recent";

        const trackerLinks: TrackerLink[] = [
          {
            label: "Radsport-News Live-Ticker (DE)",
            url: latestTicker.url,
            type: "live_blog",
          },
        ];

        upsertLiveEventNormalized(
          {
            raceId: matched?.id ?? null,
            slug:
              matched?.slug ??
              toSlug(`${item.raceName}-${latestTicker.dateIso}`),
            raceName: matched?.name ?? item.raceName,
            stageName: latestTicker.label || null,
            discipline: "road",
            gender: (matched?.gender as Gender) ?? "men",
            uciClass: matched?.uciClass ?? null,
            date: latestTicker.dateIso,
            status,
            routeSummary,
            distanceKm,
            trackerLinks,
            liveUpdates: updates,
            source: "radsport-news",
          },
          database
        );
        upserted++;
      }
    }
  } catch (error) {
    errors.push(
      `Radsport-News live index: ${error instanceof Error ? error.message : String(error)}`
    );
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// 3. Monthly UCI Calendar Cross-Reference (/kalender/kalender_UCI_{M}_{YYYY}.htm)
// ---------------------------------------------------------------------------

function parseRsnGermanDateRange(
  raw: string
): { startDate: string; endDate: string } | null {
  const cleaned = raw.replace(/\s+/g, " ").trim();
  // "DD.MM. - DD.MM.YYYY"
  const rangeMatch =
    /^(\d{1,2})\.(\d{1,2})\.\s*-\s*(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(cleaned);
  if (rangeMatch) {
    const startDay = rangeMatch[1].padStart(2, "0");
    const startMonth = rangeMatch[2].padStart(2, "0");
    const endDay = rangeMatch[3].padStart(2, "0");
    const endMonth = rangeMatch[4].padStart(2, "0");
    const endYear = Number(rangeMatch[5]);
    const startYear =
      Number(startMonth) > Number(endMonth) ? endYear - 1 : endYear;
    return {
      startDate: `${startYear}-${startMonth}-${startDay}`,
      endDate: `${endYear}-${endMonth}-${endDay}`,
    };
  }
  const single = parseHumanDateToIso(cleaned);
  return single ? { startDate: single, endDate: single } : null;
}

async function syncRsnMonthlyCalendar(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  const todayIso = getTodayIso();
  const baseYear = Number(todayIso.slice(0, 4));
  const baseMonth = Number(todayIso.slice(5, 7));

  // Fetch current month + next 2 months (unpadded month M = 1..12!)
  const monthsToFetch: Array<{ month: number; year: number }> = [];
  for (let offset = 0; offset < 3; offset++) {
    const totalMonth = baseMonth - 1 + offset;
    const year = baseYear + Math.floor(totalMonth / 12);
    const month = (totalMonth % 12) + 1;
    monthsToFetch.push({ month, year });
  }

  for (const target of monthsToFetch) {
    const url = `${RSN_BASE}/kalender/kalender_UCI_${target.month}_${target.year}.htm`;
    try {
      const { text: html } = await fetchText(url, { minDelayMs: 400 });
      const $ = cheerio.load(html);
      const $cal = $("div#LayoutContentFrameContentMain > div.LayoutKalender").first();
      if ($cal.length === 0) continue;
      if (/keine\s+termine\s+gefunden/i.test($cal.text())) continue;

      $cal.children("div").each((_idx, el) => {
        const $row = $(el);
        const dateRaw = $row.find("span.datum").first().text().trim();
        const dateRange = parseRsnGermanDateRange(dateRaw);
        if (!dateRange) return;

        const $termin = $row.find("span.termin").first();
        const codeRaw = $row.find("span.code").first().text().trim();
        // Extract race name text excluding child span.code
        const name = $termin
          .clone()
          .children("span.code")
          .remove()
          .end()
          .text()
          .replace(/\s+/g, " ")
          .trim();
        if (!name) return;
        processed++;

        const codeMatch = /\(([^,)]+),\s*([^)]+)\)/.exec(codeRaw);
        const uciClass = codeMatch ? codeMatch[1].trim() : null;
        const countryCode = codeMatch
          ? resolveCountryCode(codeMatch[2].trim())
          : null;

        const isWomen =
          /\b(women|femmes|donne|frauen|femenina)\b/i.test(name) ||
          (uciClass?.toUpperCase().includes("WWT") ?? false);

        upsertRaceNormalized(
          {
            name,
            season: Number(dateRange.startDate.slice(0, 4)),
            discipline: "road",
            gender: isWomen ? "women" : "men",
            uciClass,
            countryCode,
            startDate: dateRange.startDate,
            endDate: dateRange.endDate,
            sourceKey: "radsport-news",
            sourceUrl: url,
          },
          database
        );
        upserted++;
      });
    } catch (error) {
      errors.push(
        `Radsport-News calendar ${target.month}/${target.year}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// Exported Radsport-News Source Adapter
// ---------------------------------------------------------------------------

export const radsportNewsAdapter: SourceAdapter = {
  key: "radsport-news",
  name: "Radsport-News (DACH)",
  description:
    "German DACH TV listings (sporttv.htm), German Live-Ticker archive & commentary, and monthly UCI calendar cross-reference.",
  supportedScopes: ["full", "tv", "live", "calendar"],

  async sync(
    scope: SyncScope,
    options?: Record<string, unknown>
  ): Promise<SourceSyncResult> {
    const database = (options?.database as AppDatabase | undefined) ?? getDb();
    let totalProcessed = 0;
    let totalUpserted = 0;
    const errors: string[] = [];
    const details: Record<string, unknown> = {};

    const shouldTv = scope === "full" || scope === "tv";
    const shouldLive = scope === "full" || scope === "live";
    const shouldCal = scope === "full" || scope === "calendar";

    if (shouldTv) {
      const tv = await syncRsnTvSchedule(database);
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
      const live = await syncRsnLiveTickers(database);
      totalProcessed += live.processed;
      totalUpserted += live.upserted;
      errors.push(...live.errors);
      details.live = {
        processed: live.processed,
        upserted: live.upserted,
        errors: live.errors.length,
      };
    }

    if (shouldCal) {
      const cal = await syncRsnMonthlyCalendar(database);
      totalProcessed += cal.processed;
      totalUpserted += cal.upserted;
      errors.push(...cal.errors);
      details.calendar = {
        processed: cal.processed,
        upserted: cal.upserted,
        errors: cal.errors.length,
      };
    }

    const status =
      errors.length === 0
        ? "success"
        : totalUpserted > 0
          ? "partial"
          : "error";

    return {
      sourceKey: "radsport-news",
      scope,
      status,
      recordsProcessed: totalProcessed,
      recordsUpserted: totalUpserted,
      errorMessage: errors.length > 0 ? errors.slice(0, 5).join("; ") : null,
      details,
    };
  },
};
