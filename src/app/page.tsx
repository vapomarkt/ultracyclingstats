import React from "react";
import { getDashboardData, getUciRankings } from "@/db/queries";
import {
  DashboardClient,
  type DashboardRankingTabs,
} from "@/components/dashboard/DashboardClient";

export const dynamic = "force-dynamic";

export default function HomePage() {
  const initialData = getDashboardData();

  const initialRankings: DashboardRankingTabs = {
    roadMen: {
      riders: getUciRankings({
        discipline: "road",
        gender: "men",
        rankingType: "individual",
        limit: 10,
      }).items,
      teams: getUciRankings({
        discipline: "road",
        gender: "men",
        rankingType: "team",
        limit: 5,
      }).items,
    },
    roadWomen: {
      riders: getUciRankings({
        discipline: "road",
        gender: "women",
        rankingType: "individual",
        limit: 10,
      }).items,
      teams: getUciRankings({
        discipline: "road",
        gender: "women",
        rankingType: "team",
        limit: 5,
      }).items,
    },
    cxMen: {
      riders: getUciRankings({
        discipline: "cyclocross",
        gender: "men",
        rankingType: "individual",
        limit: 10,
      }).items,
      teams: getUciRankings({
        discipline: "cyclocross",
        gender: "men",
        rankingType: "team",
        limit: 5,
      }).items,
    },
    cxWomen: {
      riders: getUciRankings({
        discipline: "cyclocross",
        gender: "women",
        rankingType: "individual",
        limit: 10,
      }).items,
      teams: getUciRankings({
        discipline: "cyclocross",
        gender: "women",
        rankingType: "team",
        limit: 5,
      }).items,
    },
  };

  return (
    <DashboardClient
      initialData={initialData}
      initialRankings={initialRankings}
    />
  );
}
