import React from "react";
import { notFound } from "next/navigation";
import { getRiderDetailBySlug } from "@/db/queries";
import { RiderDetailClient } from "@/components/riders/RiderDetailClient";

export const dynamic = "force-dynamic";

export default async function RiderDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = getRiderDetailBySlug(slug);

  if (!detail) {
    notFound();
  }

  return <RiderDetailClient initialDetail={detail} />;
}
