import React from "react";
import { getUciRankings } from "@/db/queries";
import { RankingsClient } from "@/components/rankings/RankingsClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function RankingsPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const initialData = getUciRankings({
    discipline: firstStr(sp.discipline) ?? "road",
    gender: firstStr(sp.gender) ?? "men",
    rankingType: firstStr(sp.rankingType) ?? "individual",
    search: firstStr(sp.search),
    limit: 200,
  });

  return <RankingsClient initialData={initialData} />;
}
