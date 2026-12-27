import React from "react";
import { getRiders } from "@/db/queries";
import {
  RidersClient,
  type RidersInitialFilters,
} from "@/components/riders/RidersClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function RidersPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const search = firstStr(sp.search) ?? "";
  const discipline = firstStr(sp.discipline) ?? "all";
  const gender = firstStr(sp.gender) ?? "all";
  const nationality = firstStr(sp.nationality) ?? "all";

  const initialFilters: RidersInitialFilters = {
    search,
    discipline,
    gender,
    nationality,
  };

  const initialData = getRiders({
    search: search || undefined,
    discipline: discipline !== "all" ? discipline : undefined,
    gender: gender !== "all" ? gender : undefined,
    nationality: nationality !== "all" ? nationality : undefined,
    limit: 50,
    offset: 0,
  });

  return (
    <RidersClient
      initialData={initialData}
      initialFilters={initialFilters}
    />
  );
}
