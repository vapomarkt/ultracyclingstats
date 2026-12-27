import React from "react";
import { getTeams } from "@/db/queries";
import {
  TeamsClient,
  type TeamsInitialFilters,
} from "@/components/teams/TeamsClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function TeamsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const search = firstStr(sp.search) ?? "";
  const discipline = firstStr(sp.discipline) ?? "all";
  const gender = firstStr(sp.gender) ?? "all";
  const category = firstStr(sp.category) ?? "all";

  const initialFilters: TeamsInitialFilters = {
    search,
    discipline,
    gender,
    category,
  };

  const initialData = getTeams({
    search: search || undefined,
    discipline: discipline !== "all" ? discipline : undefined,
    gender: gender !== "all" ? gender : undefined,
    category: category !== "all" ? category : undefined,
    limit: 50,
    offset: 0,
  });

  return (
    <TeamsClient initialData={initialData} initialFilters={initialFilters} />
  );
}
