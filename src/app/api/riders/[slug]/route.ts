import { NextRequest } from "next/server";
import { getRiderDetailBySlug } from "@/db/queries";
import { handleRouteError, jsonError, jsonOk } from "../../_helpers";

export async function GET(
  _request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanedSlug = slug.trim();
    if (!cleanedSlug) {
      return jsonError("Missing rider slug", 400);
    }

    const detail = getRiderDetailBySlug(cleanedSlug);
    if (!detail) {
      return jsonError("Rider not found", 404);
    }

    return jsonOk(detail);
  } catch (error) {
    return handleRouteError(error, "Failed to load rider details");
  }
}
