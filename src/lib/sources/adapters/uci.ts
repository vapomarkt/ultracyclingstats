import { and, eq } from "drizzle-orm";
import { getDb, type AppDatabase } from "@/db";
import { uciRankings } from "@/db/schema";
import { getCountryName, getTodayIso, toSlug } from "@/lib/format";
import type {
  AgeCategory,
  Discipline,
  Gender,
  RankingType,
  SourceAdapter,
  SourceSyncResult,
  SyncScope,
} from "@/lib/types";
import { fetchJson, fetchPostFormJson } from "../http";
import {
  normalizeRiderName,
  parseAspNetDate,
  parseHumanDateToIso,
  resolveCountryCode,
  upsertRaceNormalized,
  upsertRiderNormalized,
  upsertTeamNormalized,
} from "../normalizer";

// ---------------------------------------------------------------------------
// UCI Public Calendar API Types
// ---------------------------------------------------------------------------

interface UciCalendarCompetition {
  name?: string;
  colourCode?: string;
  venue?: string;
  country?: string;
  continentCode?: string;
  dates?: string;
  detailsLink?: {
    title?: string;
    url?: string;
    isExternal?: boolean;
  };
  isUciEvent?: boolean;
  raceClass?: string;
  category?: string;
}

interface UciCalendarDay {
  day?: number;
  month?: number;
  year?: number;
  competitionDate?: string;
  items?: UciCalendarCompetition[];
}

interface UciCalendarMonth {
  month?: number;
  year?: number;
  monthName?: string;
  items?: UciCalendarDay[];
}

interface UciCalendarResponse {
  items?: UciCalendarMonth[];
}

// ---------------------------------------------------------------------------
// UCI DataRide API Types
// ---------------------------------------------------------------------------

interface DataRideSeason {
  Id?: number;
  DisciplineSeasonId?: number;
  Year?: number;
  Name?: string;
  IsCurrent?: boolean;
}

interface DataRideRankingItem {
  Id?: number;
  RankingId?: number;
  RankingTypeId?: number;
  CategoryId?: number;
  RaceTypeId?: number;
  MomentId?: number;
  RankingName?: string;
  Name?: string;
  ComputationDate?: string;
}

interface DataRideRankingGroup {
  GroupName?: string;
  Rankings?: DataRideRankingItem[];
}

interface DataRideObjectRow {
  ObjectId?: number;
  Rank?: number;
  PrecedingRank?: number | null;
  UciId?: number | string | null;
  DisplayName?: string | null;
  IndividualFullName?: string | null;
  FullName?: string | null;
  TeamName?: string | null;
  TeamCode?: string | null;
  TeamId?: number | null;
  CountryId?: number | null;
  NationName?: string | null;
  CountryIsoCode2?: string | null;
  BirthDate?: string | null;
  Ages?: number | null;
  Points?: number | null;
  ComputationDate?: string | null;
  DisciplineCode?: string | null;
}

interface DataRideObjectResponse {
  total?: number;
  data?: DataRideObjectRow[];
}

// ---------------------------------------------------------------------------
// Calendar Helpers
// ---------------------------------------------------------------------------

function parseUciDateRange(
  datesStr: string | undefined,
  fallbackDay?: { day?: number; month?: number; year?: number; competitionDate?: string }
): { startDate: string; endDate: string } | null {
  const fallbackIso = (() => {
    if (fallbackDay?.competitionDate) {
      const iso = fallbackDay.competitionDate.slice(0, 10);
      if (/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
    }
    if (fallbackDay?.year && fallbackDay?.month && fallbackDay?.day) {
      return `${fallbackDay.year}-${String(fallbackDay.month).padStart(2, "0")}-${String(fallbackDay.day).padStart(2, "0")}`;
    }
    return null;
  })();

  if (!datesStr || !datesStr.trim()) {
    return fallbackIso ? { startDate: fallbackIso, endDate: fallbackIso } : null;
  }

  const trimmed = datesStr.trim();

  // Single date like "27 Dec 2026"
  if (!trimmed.includes("-")) {
    const iso = parseHumanDateToIso(trimmed) ?? fallbackIso;
    return iso ? { startDate: iso, endDate: iso } : null;
  }

  const parts = trimmed.split(/\s*-\s*/);
  if (parts.length !== 2) {
    const iso = parseHumanDateToIso(trimmed) ?? fallbackIso;
    return iso ? { startDate: iso, endDate: iso } : null;
  }

  const rightIso = parseHumanDateToIso(parts[1]);
  if (!rightIso) {
    return fallbackIso ? { startDate: fallbackIso, endDate: fallbackIso } : null;
  }

  // Left part might be "17", "17 Jan", or "29 Dec 2026"
  const endYear = rightIso.slice(0, 4);
  const endMonthMatch = /\b([A-Za-z]+)\b/.exec(parts[1]);
  const endMonthName = endMonthMatch ? endMonthMatch[1] : "";

  let leftIso = parseHumanDateToIso(parts[0]);
  if (!leftIso && /^\d{1,2}\s+[A-Za-z]+$/.test(parts[0].trim())) {
    leftIso = parseHumanDateToIso(`${parts[0].trim()} ${endYear}`);
  } else if (!leftIso && /^\d{1,2}$/.test(parts[0].trim()) && endMonthName) {
    leftIso = parseHumanDateToIso(`${parts[0].trim()} ${endMonthName} ${endYear}`);
  }

  if (!leftIso) {
    leftIso = fallbackIso ?? rightIso;
  }

  return leftIso <= rightIso
    ? { startDate: leftIso, endDate: rightIso }
    : { startDate: rightIso, endDate: rightIso };
}

function inferGenderAndAge(name: string): {
  gender: Gender;
  ageCategory: AgeCategory;
} {
  const lower = name.toLowerCase();

  let gender: Gender = "men";
  if (/\bmixed\b/.test(lower)) {
    gender = "mixed";
  } else if (
    /\b(women|woman|femmes|feminin|feminine|donne|femenina|ladies|dames|frauen)\b/.test(
      lower
    ) ||
    /\((?:we|wu|wj)\)/i.test(name)
  ) {
    gender = "women";
  }

  let ageCategory: AgeCategory = "elite";
  if (/\b(u23|u-23|under\s*23|espoirs)\b/.test(lower)) {
    ageCategory = "u23";
  } else if (/\b(junior|juniors|u19|u-19|mj|wj)\b/.test(lower)) {
    ageCategory = "junior";
  }

  return { gender, ageCategory };
}

function inferUciClassFromName(
  name: string,
  discipline: Discipline,
  explicitClass?: string
): string | null {
  if (explicitClass?.trim()) return explicitClass.trim();
  const lower = name.toLowerCase();
  if (discipline === "cyclocross") {
    if (lower.includes("world championships")) return "CM";
    if (lower.includes("world cup")) return "CDM";
    if (lower.includes("european") || lower.includes("continental")) return "CC";
    if (lower.includes("national")) return "CN";
    return null;
  }
  if (lower.includes("world championships")) return "WC";
  if (lower.includes("worldtour")) return "UWT";
  return null;
}

function deriveSeasonFromUci(
  startDate: string,
  discipline: Discipline,
  detailsUrl?: string
): number {
  const urlMatch = /\/competition-details\/(\d{4})\//.exec(detailsUrl ?? "");
  if (urlMatch) {
    const yr = Number(urlMatch[1]);
    if (yr >= 2000 && yr <= 2100) return yr;
  }
  const year = Number(startDate.slice(0, 4));
  const month = Number(startDate.slice(5, 7));
  if (discipline === "cyclocross" && month >= 8) {
    return year + 1;
  }
  return year;
}

// ---------------------------------------------------------------------------
// Calendar Sync
// ---------------------------------------------------------------------------

async function syncUciCalendar(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  const endpoints: Array<{ url: string; discipline: Discipline; label: string }> = [
    {
      url: "https://www.uci.org/api/calendar/upcoming?discipline=ROA",
      discipline: "road",
      label: "ROA upcoming",
    },
    {
      url: "https://www.uci.org/api/calendar/upcoming?discipline=CRO",
      discipline: "cyclocross",
      label: "CRO upcoming",
    },
    {
      url: "https://www.uci.org/api/calendar/past?discipline=ROA&year=2026",
      discipline: "road",
      label: "ROA past 2026",
    },
    {
      url: "https://www.uci.org/api/calendar/past?discipline=CRO&year=2026",
      discipline: "cyclocross",
      label: "CRO past 2026",
    },
    {
      url: "https://www.uci.org/api/calendar/past?discipline=ROA&year=2025",
      discipline: "road",
      label: "ROA past 2025",
    },
    {
      url: "https://www.uci.org/api/calendar/past?discipline=CRO&year=2025",
      discipline: "cyclocross",
      label: "CRO past 2025",
    },
  ];

  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];

  for (const ep of endpoints) {
    try {
      const payload = await fetchJson<UciCalendarResponse>(ep.url, {
        minDelayMs: 350,
      });

      const months = Array.isArray(payload?.items) ? payload.items : [];
      for (const monthObj of months) {
        const days = Array.isArray(monthObj?.items) ? monthObj.items : [];
        for (const dayObj of days) {
          const comps = Array.isArray(dayObj?.items) ? dayObj.items : [];
          for (const comp of comps) {
            const name = comp.name?.trim();
            if (!name) continue;
            processed++;

            const dateRange = parseUciDateRange(comp.dates, dayObj);
            if (!dateRange) continue;

            const detailsPath = comp.detailsLink?.url?.trim() ?? "";
            const fullDetailsUrl = detailsPath
              ? detailsPath.startsWith("http")
                ? detailsPath
                : `https://www.uci.org${detailsPath.startsWith("/") ? "" : "/"}${detailsPath}`
              : null;
            const eventCodeMatch = /\/(\d+)(?:\/)?$/.exec(detailsPath);
            const eventCode = eventCodeMatch ? eventCodeMatch[1] : undefined;

            const { gender, ageCategory } = inferGenderAndAge(name);
            const season = deriveSeasonFromUci(
              dateRange.startDate,
              ep.discipline,
              detailsPath
            );
            const countryCode = resolveCountryCode(comp.country);
            const uciClass = inferUciClassFromName(
              name,
              ep.discipline,
              comp.raceClass
            );

            upsertRaceNormalized(
              {
                name,
                season,
                discipline: ep.discipline,
                gender,
                ageCategory,
                uciClass,
                countryCode,
                location: comp.venue?.trim() || null,
                startDate: dateRange.startDate,
                endDate: dateRange.endDate,
                sourceKey: "uci",
                sourceUrl: fullDetailsUrl,
                extraSourceUrls: eventCode ? { uciEventCode: eventCode } : undefined,
              },
              database
            );
            upserted++;
          }
        }
      }
    } catch (error) {
      errors.push(
        `UCI calendar (${ep.label}): ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// DataRide Official UCI Rankings Sync (3-Step Pipeline)
// ---------------------------------------------------------------------------

interface TargetRankingSpec {
  discipline: Discipline;
  disciplineId: number;
  gender: Gender;
  alsoMirrorGender?: Gender;
  rankingType: RankingType;
  rankingTypeId: number;
  categoryId: number;
  preferredRankingId: number;
  label: string;
  take: number;
}

const DATARIDE_TARGETS: readonly TargetRankingSpec[] = [
  // Road Men
  {
    discipline: "road",
    disciplineId: 10,
    gender: "men",
    rankingType: "individual",
    rankingTypeId: 1,
    categoryId: 22,
    preferredRankingId: 1,
    label: "Road Men Individual",
    take: 100,
  },
  {
    discipline: "road",
    disciplineId: 10,
    gender: "men",
    rankingType: "team",
    rankingTypeId: 2,
    categoryId: 22,
    preferredRankingId: 238,
    label: "Road Men Team",
    take: 100,
  },
  {
    discipline: "road",
    disciplineId: 10,
    gender: "men",
    rankingType: "nation",
    rankingTypeId: 3,
    categoryId: 22,
    preferredRankingId: 9,
    label: "Road Men Nation",
    take: 100,
  },
  // Road Women
  {
    discipline: "road",
    disciplineId: 10,
    gender: "women",
    rankingType: "individual",
    rankingTypeId: 1,
    categoryId: 23,
    preferredRankingId: 32,
    label: "Road Women Individual",
    take: 100,
  },
  {
    discipline: "road",
    disciplineId: 10,
    gender: "women",
    rankingType: "team",
    rankingTypeId: 2,
    categoryId: 23,
    preferredRankingId: 35,
    label: "Road Women Team",
    take: 100,
  },
  {
    discipline: "road",
    disciplineId: 10,
    gender: "women",
    rankingType: "nation",
    rankingTypeId: 3,
    categoryId: 23,
    preferredRankingId: 34,
    label: "Road Women Nation",
    take: 100,
  },
  // Cyclo-cross Men
  {
    discipline: "cyclocross",
    disciplineId: 3,
    gender: "men",
    rankingType: "individual",
    rankingTypeId: 1,
    categoryId: 22,
    preferredRankingId: 163,
    label: "CX Men Individual",
    take: 100,
  },
  {
    discipline: "cyclocross",
    disciplineId: 3,
    gender: "men",
    rankingType: "nation",
    rankingTypeId: 3,
    categoryId: 22,
    preferredRankingId: 164,
    label: "CX Men Nation",
    take: 80,
  },
  // Cyclo-cross Women
  {
    discipline: "cyclocross",
    disciplineId: 3,
    gender: "women",
    rankingType: "individual",
    rankingTypeId: 1,
    categoryId: 23,
    preferredRankingId: 168,
    label: "CX Women Individual",
    take: 100,
  },
  {
    discipline: "cyclocross",
    disciplineId: 3,
    gender: "women",
    rankingType: "nation",
    rankingTypeId: 3,
    categoryId: 23,
    preferredRankingId: 169,
    label: "CX Women Nation",
    take: 80,
  },
  // Cyclo-cross Teams (combined CategoryId=45, stored for men & women tabs)
  {
    discipline: "cyclocross",
    disciplineId: 3,
    gender: "men",
    alsoMirrorGender: "women",
    rankingType: "team",
    rankingTypeId: 2,
    categoryId: 45,
    preferredRankingId: 210,
    label: "CX Combined Team",
    take: 60,
  },
];

async function discoverDataRideCatalog(
  disciplineId: number
): Promise<{
  seasonId: number;
  seasonYear: number;
  rankings: DataRideRankingItem[];
}> {
  const seasons = await fetchJson<DataRideSeason[]>(
    `https://dataride.uci.ch/iframe/GetDisciplineSeasons/?disciplineId=${disciplineId}`,
    {
      minDelayMs: 350,
      headers: {
        Referer: `https://dataride.uci.ch/iframe/rankings/${disciplineId}`,
      },
    }
  );

  const sortedSeasons = [...(Array.isArray(seasons) ? seasons : [])].sort(
    (a, b) => (b.Year ?? 0) - (a.Year ?? 0)
  );

  for (const season of sortedSeasons.slice(0, 3)) {
    const seasonId = season.Id ?? season.DisciplineSeasonId;
    if (!seasonId) continue;

    const form = new URLSearchParams({
      disciplineId: String(disciplineId),
      take: "40",
      skip: "0",
      page: "1",
      pageSize: "40",
      "filter[filters][0][field]": "SeasonId",
      "filter[filters][0][value]": String(seasonId),
    });

    const groups = await fetchPostFormJson<DataRideRankingGroup[]>(
      "https://dataride.uci.ch/iframe/RankingsDiscipline/",
      form,
      {
        minDelayMs: 350,
        headers: {
          Referer: `https://dataride.uci.ch/iframe/rankings/${disciplineId}`,
        },
      }
    );

    const flat: DataRideRankingItem[] = [];
    for (const grp of Array.isArray(groups) ? groups : []) {
      if (Array.isArray(grp?.Rankings)) {
        for (const item of grp.Rankings) {
          if (item && (item.MomentId ?? 0) > 0) {
            flat.push(item);
          }
        }
      }
    }

    if (flat.length > 0) {
      return {
        seasonId,
        seasonYear: season.Year ?? new Date().getUTCFullYear(),
        rankings: flat,
      };
    }
  }

  throw new Error(
    `No active DataRide ranking catalog found for disciplineId=${disciplineId}`
  );
}

function findRankingMeta(
  catalog: DataRideRankingItem[],
  spec: TargetRankingSpec
): DataRideRankingItem | undefined {
  // 1. Exact preferred ranking ID
  const byId = catalog.find(
    (r) => (r.Id ?? r.RankingId) === spec.preferredRankingId
  );
  if (byId) return byId;

  // 2. Match by (RankingTypeId, CategoryId) prioritizing "World Ranking" / "UCI"
  const matching = catalog.filter(
    (r) =>
      r.RankingTypeId === spec.rankingTypeId &&
      r.CategoryId === spec.categoryId
  );
  if (matching.length === 0) return undefined;

  const worldMatch = matching.find((r) =>
    /world\s*ranking|individual|team|nation/i.test(
      `${r.RankingName ?? ""} ${r.Name ?? ""}`
    )
  );
  return worldMatch ?? matching[0];
}

function titleCaseNation(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\b\p{L}/gu, (ch) => ch.toUpperCase());
}

async function syncUciDataRideRankings(
  database: AppDatabase
): Promise<{ processed: number; upserted: number; errors: string[] }> {
  let processed = 0;
  let upserted = 0;
  const errors: string[] = [];
  const todayIso = getTodayIso();

  const catalogs = new Map<
    number,
    { seasonId: number; seasonYear: number; rankings: DataRideRankingItem[] }
  >();

  for (const disciplineId of [10, 3]) {
    try {
      const cat = await discoverDataRideCatalog(disciplineId);
      catalogs.set(disciplineId, cat);
    } catch (error) {
      errors.push(
        `DataRide catalog (disciplineId=${disciplineId}): ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  for (const spec of DATARIDE_TARGETS) {
    const catalog = catalogs.get(spec.disciplineId);
    if (!catalog) continue;

    const meta = findRankingMeta(catalog.rankings, spec);
    if (!meta) {
      errors.push(`DataRide ranking metadata missing for ${spec.label}`);
      continue;
    }

    const rankingId = meta.Id ?? meta.RankingId ?? spec.preferredRankingId;
    const momentId = meta.MomentId;
    if (!momentId) continue;

    try {
      const form = new URLSearchParams({
        rankingId: String(rankingId),
        disciplineId: String(spec.disciplineId),
        rankingTypeId: String(spec.rankingTypeId),
        take: String(spec.take),
        skip: "0",
        page: "1",
        pageSize: String(spec.take),
        "filter[filters][0][field]": "RaceTypeId",
        "filter[filters][0][value]": String(meta.RaceTypeId ?? 0),
        "filter[filters][1][field]": "CategoryId",
        "filter[filters][1][value]": String(meta.CategoryId ?? spec.categoryId),
        "filter[filters][2][field]": "SeasonId",
        "filter[filters][2][value]": String(catalog.seasonId),
        "filter[filters][3][field]": "MomentId",
        "filter[filters][3][value]": String(momentId),
      });

      const resp = await fetchPostFormJson<DataRideObjectResponse>(
        "https://dataride.uci.ch/iframe/ObjectRankings/",
        form,
        {
          minDelayMs: 350,
          headers: {
            Referer: `https://dataride.uci.ch/iframe/rankings/${spec.disciplineId}`,
          },
        }
      );

      const rows = Array.isArray(resp?.data) ? resp.data : [];
      if (rows.length === 0) continue;

      const snapshotDate =
        parseAspNetDate(rows[0]?.ComputationDate) ??
        parseAspNetDate(meta.ComputationDate) ??
        todayIso;

      const gendersToWrite: Gender[] = spec.alsoMirrorGender
        ? [spec.gender, spec.alsoMirrorGender]
        : [spec.gender];

      const preparedRows: Array<{
        rank: number;
        prevRank: number | null;
        entityName: string;
        entitySlug: string | null;
        nationality: string | null;
        teamName: string | null;
        points: number;
      }> = [];

      for (const row of rows) {
        const rank = Number(row.Rank);
        if (!Number.isFinite(rank) || rank <= 0) continue;
        processed++;

        const prevRank =
          row.PrecedingRank !== null &&
          row.PrecedingRank !== undefined &&
          Number(row.PrecedingRank) > 0
            ? Number(row.PrecedingRank)
            : null;
        const points =
          typeof row.Points === "number" && Number.isFinite(row.Points)
            ? row.Points
            : 0;
        const iso2 =
          resolveCountryCode(row.CountryIsoCode2) ??
          resolveCountryCode(row.NationName?.trim());

        if (spec.rankingType === "individual") {
          const rawName = (
            row.DisplayName ??
            row.IndividualFullName ??
            row.FullName ??
            ""
          ).trim();
          if (!rawName) continue;

          const norm = normalizeRiderName(rawName);
          const teamName = row.TeamName?.trim() || null;
          const birthDate = parseAspNetDate(row.BirthDate);

          // Link or create team if present
          let teamId: number | null = null;
          if (teamName) {
            const teamRes = upsertTeamNormalized(
              {
                name: teamName,
                code: row.TeamCode?.trim() || null,
                discipline: spec.discipline,
                gender: spec.gender,
                season: catalog.seasonYear,
                sourceKey: "uci",
              },
              database
            );
            teamId = teamRes.team.id;
          }

          // Seed/update rider with authoritative UCI rank & points
          const riderRes = upsertRiderNormalized(
            {
              fullName: norm.fullName,
              firstName: norm.firstName,
              lastName: norm.lastName,
              slug: norm.slug,
              nationality: iso2,
              gender: spec.gender,
              birthDate,
              teamId,
              teamName,
              discipline: spec.discipline,
              uciRoadRank: spec.discipline === "road" ? rank : undefined,
              uciRoadPoints: spec.discipline === "road" ? points : undefined,
              uciCxRank: spec.discipline === "cyclocross" ? rank : undefined,
              uciCxPoints: spec.discipline === "cyclocross" ? points : undefined,
              sourceKey: "uci",
              extraSourceUrls: row.UciId ? { uciId: String(row.UciId) } : undefined,
            },
            database
          );

          preparedRows.push({
            rank,
            prevRank,
            entityName: riderRes?.rider.fullName ?? norm.fullName,
            entitySlug: riderRes?.rider.slug ?? norm.slug,
            nationality: iso2,
            teamName,
            points,
          });
        } else if (spec.rankingType === "team") {
          const rawTeam = (row.TeamName ?? row.FullName ?? row.DisplayName ?? "").trim();
          if (!rawTeam) continue;

          const teamRes = upsertTeamNormalized(
            {
              name: rawTeam,
              code: row.TeamCode?.trim() || null,
              discipline: spec.discipline,
              gender: spec.gender,
              countryCode: iso2,
              season: catalog.seasonYear,
              uciRank: rank,
              uciPoints: points,
              sourceKey: "uci",
            },
            database
          );

          preparedRows.push({
            rank,
            prevRank,
            entityName: teamRes.team.name,
            entitySlug: teamRes.team.slug,
            nationality: iso2,
            teamName: row.TeamCode?.trim() || null,
            points,
          });
        } else {
          // Nation ranking
          const rawNation = (row.FullName ?? row.NationName ?? "").trim();
          const entityName =
            (iso2 ? getCountryName(iso2, "en") : "") ||
            titleCaseNation(rawNation);
          if (!entityName) continue;

          preparedRows.push({
            rank,
            prevRank,
            entityName,
            entitySlug: toSlug(entityName),
            nationality: iso2,
            teamName: null,
            points,
          });
        }
      }

      database.transaction((tx) => {
        for (const genderVal of gendersToWrite) {
          tx.delete(uciRankings)
            .where(
              and(
                eq(uciRankings.discipline, spec.discipline),
                eq(uciRankings.gender, genderVal),
                eq(uciRankings.rankingType, spec.rankingType),
                eq(uciRankings.snapshotDate, snapshotDate)
              )
            )
            .run();

          for (const item of preparedRows) {
            tx.insert(uciRankings)
              .values({
                discipline: spec.discipline,
                gender: genderVal,
                rankingType: spec.rankingType,
                rank: item.rank,
                prevRank: item.prevRank,
                entityName: item.entityName,
                entitySlug: item.entitySlug,
                nationality: item.nationality,
                teamName: item.teamName,
                points: item.points,
                snapshotDate,
                source: "uci",
              })
              .run();
            upserted++;
          }
        }
      });
    } catch (error) {
      errors.push(
        `DataRide ${spec.label}: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  return { processed, upserted, errors };
}

// ---------------------------------------------------------------------------
// Exported UCI Source Adapter
// ---------------------------------------------------------------------------

export const uciAdapter: SourceAdapter = {
  key: "uci",
  name: "UCI Official & DataRide",
  description:
    "Official UCI Road & Cyclo-cross calendars plus authoritative DataRide Individual, Team, and Nation UCI Rankings.",
  supportedScopes: ["full", "calendar", "rankings", "riders", "teams"],

  async sync(
    scope: SyncScope,
    options?: Record<string, unknown>
  ): Promise<SourceSyncResult> {
    const database = (options?.database as AppDatabase | undefined) ?? getDb();
    let totalProcessed = 0;
    let totalUpserted = 0;
    const errors: string[] = [];
    const details: Record<string, unknown> = {};

    const shouldCalendar = scope === "full" || scope === "calendar";
    const shouldRankings =
      scope === "full" ||
      scope === "rankings" ||
      scope === "riders" ||
      scope === "teams";

    if (shouldCalendar) {
      const cal = await syncUciCalendar(database);
      totalProcessed += cal.processed;
      totalUpserted += cal.upserted;
      errors.push(...cal.errors);
      details.calendar = {
        processed: cal.processed,
        upserted: cal.upserted,
        errors: cal.errors.length,
      };
    }

    if (shouldRankings) {
      const rk = await syncUciDataRideRankings(database);
      totalProcessed += rk.processed;
      totalUpserted += rk.upserted;
      errors.push(...rk.errors);
      details.rankings = {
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
      sourceKey: "uci",
      scope,
      status,
      recordsProcessed: totalProcessed,
      recordsUpserted: totalUpserted,
      errorMessage: errors.length > 0 ? errors.slice(0, 5).join("; ") : null,
      details,
    };
  },
};
