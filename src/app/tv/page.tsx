import React from "react";
import { getCalendarRaces, getPreferences, getTvSchedule } from "@/db/queries";
import {
  TvGuideClient,
  type TvInitialFilters,
} from "@/components/tv/TvGuideClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function TvPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const prefs = getPreferences();

  const countryCode = firstStr(sp.countryCode) ?? prefs.defaultTvCountry ?? "DE";
  const accessType = firstStr(sp.accessType) ?? "all";
  const discipline = firstStr(sp.discipline) ?? "all";
  const includePast =
    firstStr(sp.includePast) === "true" || firstStr(sp.includePast) === "1";
  const search = firstStr(sp.search) ?? "";

  const initialFilters: TvInitialFilters = {
    countryCode,
    accessType,
    discipline,
    includePast,
    search,
  };

  const initialData = getTvSchedule({
    countryCode: countryCode !== "all" ? countryCode : undefined,
    accessType: accessType !== "all" ? accessType : undefined,
    discipline: discipline !== "all" ? discipline : undefined,
    includePast,
    search: search || undefined,
    limit: 250,
  });

  const racePicker = getCalendarRaces({ limit: 120 }).items.map((r) => ({
    id: r.id,
    name: `${r.name} (${r.season})`,
    startDate: r.startDate,
  }));

  return (
    <TvGuideClient
      initialData={initialData}
      initialFilters={initialFilters}
      raceOptions={racePicker}
    />
  );
}
