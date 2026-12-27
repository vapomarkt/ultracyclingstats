import { getLiveHubData } from "@/db/queries";
import { handleRouteError, jsonOk } from "../_helpers";

export async function GET() {
  try {
    const data = getLiveHubData();
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load live hub data");
  }
}
