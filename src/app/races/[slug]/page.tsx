import React from "react";
import { notFound } from "next/navigation";
import { getRaceDetailBySlug } from "@/db/queries";
import { RaceDetailClient } from "@/components/races/RaceDetailClient";

export const dynamic = "force-dynamic";

export default async function RaceDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = getRaceDetailBySlug(slug);

  if (!detail) {
    notFound();
  }

  return <RaceDetailClient initialDetail={detail} />;
}
