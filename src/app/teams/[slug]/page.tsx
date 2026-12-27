import React from "react";
import { notFound } from "next/navigation";
import { getTeamDetailBySlug } from "@/db/queries";
import { TeamDetailClient } from "@/components/teams/TeamDetailClient";

export const dynamic = "force-dynamic";

export default async function TeamDetailPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const detail = getTeamDetailBySlug(slug);

  if (!detail) {
    notFound();
  }

  return <TeamDetailClient detail={detail} />;
}
