import React from "react";
import { getEnrichedWatchlist } from "@/db/queries";
import { WatchlistClient } from "@/components/watchlist/WatchlistClient";

export const dynamic = "force-dynamic";

export default function WatchlistPage() {
  const initialItems = getEnrichedWatchlist();
  return <WatchlistClient initialItems={initialItems} />;
}
