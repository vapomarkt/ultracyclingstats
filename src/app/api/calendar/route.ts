import { NextRequest } from "next/server";
import { getCalendarRaces } from "@/db/queries";
import {
  handleRouteError,
  jsonOk,
  parseOptionalBool,
  parseOptionalInt,
  parseOptionalString,
} from "../_helpers";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = getCalendarRaces({
      season: parseOptionalInt(sp.get("season")),
      month: parseOptionalInt(sp.get("month")),
      discipline: parseOptionalString(sp.get("discipline")),
      gender: parseOptionalString(sp.get("gender")),
      ageCategory: parseOptionalString(sp.get("ageCategory")),
      uciClass: parseOptionalString(sp.get("uciClass")),
      countryCode: parseOptionalString(sp.get("countryCode")),
      tvOnly: parseOptionalBool(sp.get("tvOnly")),
      tvCountry: parseOptionalString(sp.get("tvCountry")),
      search: parseOptionalString(sp.get("search")),
      status: parseOptionalString(sp.get("status")),
      fromDate: parseOptionalString(sp.get("fromDate")),
      toDate: parseOptionalString(sp.get("toDate")),
      limit: parseOptionalInt(sp.get("limit")),
      offset: parseOptionalInt(sp.get("offset")),
    });
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load race calendar");
  }
}
