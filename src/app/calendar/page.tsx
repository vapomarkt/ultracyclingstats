import React from "react";
import { getCalendarRaces, getPreferences } from "@/db/queries";
import {
  CalendarClient,
  type CalendarInitialFilters,
} from "@/components/calendar/CalendarClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function CalendarPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const prefs = getPreferences();

  const seasonStr = firstStr(sp.season) ?? "all";
  const monthStr = firstStr(sp.month) ?? "all";
  const discipline = firstStr(sp.discipline) ?? "all";
  const gender = firstStr(sp.gender) ?? "all";
  const ageCategory = firstStr(sp.ageCategory) ?? "all";
  const uciClass = firstStr(sp.uciClass) ?? "all";
  const countryCode = firstStr(sp.countryCode) ?? "all";
  const tvOnly = firstStr(sp.tvOnly) === "true" || firstStr(sp.tvOnly) === "1";
  const tvCountry = firstStr(sp.tvCountry) ?? prefs.defaultTvCountry ?? "DE";
  const search = firstStr(sp.search) ?? "";

  const initialFilters: CalendarInitialFilters = {
    season: seasonStr,
    month: monthStr,
    discipline,
    gender,
    ageCategory,
    uciClass,
    countryCode,
    tvOnly,
    tvCountry,
    search,
  };

  const initialData = getCalendarRaces({
    season: seasonStr !== "all" ? Number(seasonStr) : undefined,
    month: monthStr !== "all" ? Number(monthStr) : undefined,
    discipline: discipline !== "all" ? discipline : undefined,
    gender: gender !== "all" ? gender : undefined,
    ageCategory: ageCategory !== "all" ? ageCategory : undefined,
    uciClass: uciClass !== "all" ? uciClass : undefined,
    countryCode: countryCode !== "all" ? countryCode : undefined,
    tvOnly,
    tvCountry: tvCountry !== "all" ? tvCountry : undefined,
    search: search || undefined,
    limit: 75,
    offset: 0,
  });

  return (
    <CalendarClient
      initialData={initialData}
      initialFilters={initialFilters}
    />
  );
}
