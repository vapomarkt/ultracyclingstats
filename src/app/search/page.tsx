import React from "react";
import { globalSearch } from "@/db/queries";
import { SearchClient } from "@/components/search/SearchClient";

export const dynamic = "force-dynamic";

function firstStr(val: string | string[] | undefined): string | undefined {
  if (Array.isArray(val)) return val[0];
  return val;
}

export default async function SearchPage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const sp = await searchParams;
  const q = firstStr(sp.q) ?? "";
  const initialData = globalSearch(q, 25);

  return <SearchClient initialData={initialData} />;
}
