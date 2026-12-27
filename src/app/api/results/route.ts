import { NextRequest } from "next/server";
import { getResultsRaces } from "@/db/queries";
import {
  handleRouteError,
  jsonOk,
  parseOptionalInt,
  parseOptionalString,
} from "../_helpers";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = getResultsRaces({
      season: parseOptionalInt(sp.get("season")),
      month: parseOptionalInt(sp.get("month")),
      discipline: parseOptionalString(sp.get("discipline")),
      gender: parseOptionalString(sp.get("gender")),
      ageCategory: parseOptionalString(sp.get("ageCategory")),
      uciClass: parseOptionalString(sp.get("uciClass")),
      countryCode: parseOptionalString(sp.get("countryCode")),
      search: parseOptionalString(sp.get("search")),
      limit: parseOptionalInt(sp.get("limit")),
      offset: parseOptionalInt(sp.get("offset")),
    });
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load race results");
  }
}
