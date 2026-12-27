import { NextRequest } from "next/server";
import { globalSearch } from "@/db/queries";
import {
  handleRouteError,
  jsonOk,
  parseOptionalInt,
  parseOptionalString,
} from "../_helpers";

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const q = parseOptionalString(sp.get("q")) ?? "";
    const limit = parseOptionalInt(sp.get("limit"));
    const data = globalSearch(q, limit);
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to perform global search");
  }
}
