import React from "react";
import { getLiveHubData } from "@/db/queries";
import { LiveHubClient } from "@/components/live/LiveHubClient";

export const dynamic = "force-dynamic";

export default function LivePage() {
  const initialData = getLiveHubData();
  return <LiveHubClient initialData={initialData} />;
}
