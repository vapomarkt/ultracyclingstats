import { NextRequest } from "next/server";
import { getDashboardData } from "@/db/queries";
import { handleRouteError, jsonOk, parseOptionalString } from "../_helpers";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = getDashboardData({
      countryCode: parseOptionalString(sp.get("countryCode")),
      discipline: parseOptionalString(sp.get("discipline")),
      gender: parseOptionalString(sp.get("gender")),
    });
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load dashboard data");
  }
}
