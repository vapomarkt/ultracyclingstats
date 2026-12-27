import { getSyncStatus } from "@/db/queries";
import { handleRouteError, jsonOk } from "../../_helpers";

export async function GET() {
  try {
    const status = getSyncStatus();
    return jsonOk(status);
  } catch (error) {
    return handleRouteError(error, "Failed to load sync status");
  }
}
