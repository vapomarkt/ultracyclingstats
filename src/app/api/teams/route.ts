import { NextRequest } from "next/server";
import { getTeams } from "@/db/queries";
import {
  handleRouteError,
  jsonOk,
  parseOptionalInt,
  parseOptionalString,
} from "../_helpers";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = getTeams({
      search: parseOptionalString(sp.get("search")),
      discipline: parseOptionalString(sp.get("discipline")),
      gender: parseOptionalString(sp.get("gender")),
      category: parseOptionalString(sp.get("category")),
      countryCode: parseOptionalString(sp.get("countryCode")),
      season: parseOptionalInt(sp.get("season")),
      limit: parseOptionalInt(sp.get("limit")),
      offset: parseOptionalInt(sp.get("offset")),
    });
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load teams");
  }
}
