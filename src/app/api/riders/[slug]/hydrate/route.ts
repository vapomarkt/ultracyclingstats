import { NextRequest } from "next/server";
import { z } from "zod";
import { hydrateRiderOnDemand } from "@/lib/sources/on-demand";
import {
  formatZodIssues,
  handleRouteError,
  jsonError,
  jsonOk,
} from "../../../_helpers";

const hydrateBodySchema = z.object({
  force: z.boolean().optional().default(true),
});

export async function POST(
  request: NextRequest,
  { params }: { params: Promise<{ slug: string }> }
) {
  try {
    const { slug } = await params;
    const cleanedSlug = slug.trim();
    if (!cleanedSlug) {
      return jsonError("Missing rider slug", 400);
    }

    let rawBody: unknown = {};
    const text = await request.text();
    if (text.trim().length > 0) {
      try {
        rawBody = JSON.parse(text);
      } catch {
        return jsonError("Invalid JSON request body", 400);
      }
    }

    const parsed = hydrateBodySchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonError(
        "Invalid hydrate payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const detail = await hydrateRiderOnDemand(cleanedSlug, parsed.data.force);
    if (!detail) {
      return jsonError("Rider not found", 404);
    }

    return jsonOk(detail);
  } catch (error) {
    return handleRouteError(error, "Failed to hydrate rider details");
  }
}
