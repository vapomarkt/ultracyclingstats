import { NextRequest } from "next/server";
import { z } from "zod";
import {
  addWatchlistItem,
  getEnrichedWatchlist,
  removeWatchlistItem,
} from "@/db/queries";
import {
  formatZodIssues,
  handleRouteError,
  jsonError,
  jsonOk,
  parseJsonBody,
  parseOptionalString,
} from "../_helpers";

const watchlistEntityTypeSchema = z.enum(["race", "rider", "team"]);

const addWatchlistSchema = z.object({
  entityType: watchlistEntityTypeSchema,
  entitySlug: z.string().trim().min(1, "entitySlug is required").max(200),
  entityName: z.string().trim().min(1, "entityName is required").max(240),
  meta: z.record(z.string(), z.unknown()).optional(),
});

const removeWatchlistSchema = z.object({
  entityType: watchlistEntityTypeSchema,
  entitySlug: z.string().trim().min(1, "entitySlug is required").max(200),
});

export async function GET(request: NextRequest) {
  try {
    const countryCode = parseOptionalString(
      request.nextUrl.searchParams.get("countryCode")
    );
    const items = getEnrichedWatchlist(undefined, countryCode);
    return jsonOk({ items, total: items.length });
  } catch (error) {
    return handleRouteError(error, "Failed to load watchlist");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    if (!body.ok) return body.response;

    const parsed = addWatchlistSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(
        "Invalid watchlist payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const item = addWatchlistItem(parsed.data);
    return jsonOk(item, 201);
  } catch (error) {
    return handleRouteError(error, "Failed to add watchlist item");
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const queryEntityType = parseOptionalString(sp.get("entityType"));
    const queryEntitySlug = parseOptionalString(sp.get("entitySlug"));

    let rawInput: unknown;
    if (queryEntityType !== undefined || queryEntitySlug !== undefined) {
      rawInput = {
        entityType: queryEntityType,
        entitySlug: queryEntitySlug,
      };
    } else {
      const body = await parseJsonBody(request);
      if (!body.ok) {
        return jsonError(
          "Provide entityType and entitySlug as query parameters or JSON body",
          400
        );
      }
      rawInput = body.data;
    }

    const parsed = removeWatchlistSchema.safeParse(rawInput);
    if (!parsed.success) {
      return jsonError(
        "Invalid watchlist delete payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const deleted = removeWatchlistItem(
      parsed.data.entityType,
      parsed.data.entitySlug
    );
    if (!deleted) {
      return jsonError("Watchlist item not found", 404);
    }

    return jsonOk({
      deleted: true,
      entityType: parsed.data.entityType,
      entitySlug: parsed.data.entitySlug,
    });
  } catch (error) {
    return handleRouteError(error, "Failed to remove watchlist item");
  }
}
