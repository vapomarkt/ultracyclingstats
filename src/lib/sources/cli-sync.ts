import { closeDb } from "@/db";
import { getSyncStatus } from "@/db/queries";
import type { SyncScope } from "@/lib/types";
import { ADAPTERS, runSync } from "./sync-engine";

const VALID_SCOPES = new Set<SyncScope>([
  "full",
  "calendar",
  "results",
  "rankings",
  "tv",
  "live",
  "riders",
  "teams",
]);

function parseCliArgs(argv: string[]): { sourceKey: string; scope: SyncScope } {
  let sourceKey = "all";
  let scope: SyncScope = "full";

  for (const arg of argv) {
    if (arg.startsWith("--source=")) {
      sourceKey = arg.slice("--source=".length).trim().toLowerCase();
    } else if (arg.startsWith("--scope=")) {
      const candidate = arg.slice("--scope=".length).trim().toLowerCase() as SyncScope;
      if (VALID_SCOPES.has(candidate)) {
        scope = candidate;
      } else {
        throw new Error(
          `Invalid --scope="${candidate}". Valid values: ${Array.from(VALID_SCOPES).join(", ")}`
        );
      }
    } else if (arg === "--help" || arg === "-h") {
      console.log(
        [
          "UltraCyclingStats CLI Sync Runner",
          "",
          "Usage:",
          "  npm run sync [-- --source=<source> --scope=<scope>]",
          "",
          `Sources: all, ${ADAPTERS.map((a) => a.key).join(", ")}`,
          `Scopes:  ${Array.from(VALID_SCOPES).join(", ")}`,
        ].join("\n")
      );
      process.exit(0);
    }
  }

  return { sourceKey, scope };
}

async function main(): Promise<void> {
  const { sourceKey, scope } = parseCliArgs(process.argv.slice(2));
  console.log(
    `[UltraCyclingStats Sync] Starting sync (source=${sourceKey}, scope=${scope})...`
  );

  try {
    const summary = await runSync({ sourceKey, scope });
    console.log("");
    console.log("=== Per-Source Sync Summary ===");
    for (const r of summary.results) {
      const errNote = r.errorMessage ? ` | note: ${r.errorMessage}` : "";
      console.log(
        `  [${r.status.toUpperCase().padEnd(7)}] ${r.sourceKey.padEnd(14)} processed=${String(r.recordsProcessed).padStart(5)} upserted=${String(r.recordsUpserted).padStart(5)}${errNote}`
      );
    }

    const status = getSyncStatus();
    console.log("");
    console.log("=== Database Record Totals ===");
    console.log(`  Races:            ${status.counts.races}`);
    console.log(`  Stages:           ${status.counts.stages}`);
    console.log(`  Riders:           ${status.counts.riders}`);
    console.log(`  Teams:            ${status.counts.teams}`);
    console.log(`  Race Results:     ${status.counts.raceResults}`);
    console.log(`  Startlist Rows:   ${status.counts.startlistEntries}`);
    console.log(`  Race History:     ${status.counts.raceHistory}`);
    console.log(`  TV Broadcasts:    ${status.counts.tvBroadcasts}`);
    console.log(`  UCI Rankings:     ${status.counts.uciRankings}`);
    console.log(`  Live Events:      ${status.counts.liveEvents}`);
    console.log(
      `  Duration:         ${(summary.durationMs / 1000).toFixed(1)}s (housekeeping: ${summary.housekeeping.racesUpdated} races updated, ${summary.housekeeping.liveEventsRefreshed} live events refreshed)`
    );

    const allErrored =
      summary.results.length > 0 &&
      summary.results.every((r) => r.status === "error");
    closeDb();
    process.exit(allErrored ? 1 : 0);
  } catch (error) {
    console.error(
      "[UltraCyclingStats Sync] Fatal error:",
      error instanceof Error ? error.message : String(error)
    );
    closeDb();
    process.exit(1);
  }
}

void main();
