import React from "react";
import { getCalendarRaces, getSyncStatus, getTvSchedule } from "@/db/queries";
import { SyncClient } from "@/components/sync/SyncClient";

export const dynamic = "force-dynamic";

export default function SyncPage() {
  const initialStatus = getSyncStatus();
  const tvAll = getTvSchedule({ includePast: true, limit: 250 });
  const manualBroadcasts = tvAll.items.filter((b) => b.isManual);
  const raceOptions = getCalendarRaces({ limit: 120 }).items.map((r) => ({
    id: r.id,
    name: `${r.name} (${r.season})`,
    startDate: r.startDate,
  }));

  return (
    <SyncClient
      initialStatus={initialStatus}
      initialManualBroadcasts={manualBroadcasts}
      raceOptions={raceOptions}
    />
  );
}
