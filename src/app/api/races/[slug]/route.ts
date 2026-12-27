import { NextRequest } from "next/server";
import { getRaceDetailBySlug } from "@/db/queries";
import { handleRouteError, jsonError, jsonOk } from "../../_helpers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanedSlug = slug.trim();
    if (!cleanedSlug) {
      return jsonError("Missing race slug", 400);
    }

    const detail = getRaceDetailBySlug(cleanedSlug);
    if (!detail) {
      return jsonError("Race not found", 404);
    }

    return jsonOk(detail);
  } catch (error) {
    return handleRouteError(error, "Failed to load race details");
  }
}
