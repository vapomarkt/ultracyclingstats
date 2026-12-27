import { getSqlite } from "@/db";
import { getSyncStatus } from "@/db/queries";
import { jsonError, jsonOk } from "../_helpers";

export async function GET() {
  const timestamp = new Date().toISOString();
  try {
    const sqlite = getSqlite();
    const check = sqlite.prepare("SELECT 1 AS ok").get() as
      | { ok: number }
      | undefined;

    if (!check || check.ok !== 1) {
      return jsonError("Database health check failed", 500, { timestamp });
    }

    const syncStatus = getSyncStatus();
    return jsonOk({
      status: "ok",
      timestamp,
      dbCounts: syncStatus.counts,
    });
  } catch (error) {
    console.error("[API /api/health] Database health check failed:", error);
    return jsonError("Database unavailable", 500, { timestamp });
  }
}
