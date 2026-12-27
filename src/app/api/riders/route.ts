import { NextRequest } from "next/server";
import { getRiders } from "@/db/queries";
import {
  handleRouteError,
  jsonOk,
  parseOptionalInt,
  parseOptionalString,
} from "../_helpers";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = getRiders({
      search: parseOptionalString(sp.get("search")),
      discipline: parseOptionalString(sp.get("discipline")),
      gender: parseOptionalString(sp.get("gender")),
      nationality: parseOptionalString(sp.get("nationality")),
      teamSlug: parseOptionalString(sp.get("teamSlug")),
      limit: parseOptionalInt(sp.get("limit")),
      offset: parseOptionalInt(sp.get("offset")),
    });
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load riders");
  }
}
