import { NextRequest } from "next/server";
import { getTeamDetailBySlug } from "@/db/queries";
import { handleRouteError, jsonError, jsonOk } from "../../_helpers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanedSlug = slug.trim();
    if (!cleanedSlug) {
      return jsonError("Missing team slug", 400);
    }

    const detail = getTeamDetailBySlug(cleanedSlug);
    if (!detail) {
      return jsonError("Team not found", 404);
    }

    return jsonOk(detail);
  } catch (error) {
    return handleRouteError(error, "Failed to load team details");
  }
}
