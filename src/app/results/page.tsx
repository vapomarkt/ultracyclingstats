import React from "react";
import { getResultsRaces } from "@/db/queries";
import {
  ResultsClient,
  type ResultsInitialFilters,
} from "@/components/results/ResultsClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function ResultsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const season = firstStr(sp.season) ?? "all";
  const month = firstStr(sp.month) ?? "all";
  const discipline = firstStr(sp.discipline) ?? "all";
  const gender = firstStr(sp.gender) ?? "all";
  const ageCategory = firstStr(sp.ageCategory) ?? "all";
  const uciClass = firstStr(sp.uciClass) ?? "all";
  const search = firstStr(sp.search) ?? "";

  const initialFilters: ResultsInitialFilters = {
    season,
    month,
    discipline,
    gender,
    ageCategory,
    uciClass,
    search,
  };

  const initialData = getResultsRaces({
    season: season !== "all" ? Number(season) : undefined,
    month: month !== "all" ? Number(month) : undefined,
    discipline: discipline !== "all" ? discipline : undefined,
    gender: gender !== "all" ? gender : undefined,
    ageCategory: ageCategory !== "all" ? ageCategory : undefined,
    uciClass: uciClass !== "all" ? uciClass : undefined,
    search: search || undefined,
    limit: 50,
    offset: 0,
  });

  return (
    <ResultsClient
      initialData={initialData}
      initialFilters={initialFilters}
    />
  );
}
