import { NextRequest } from "next/server";
import { z } from "zod";
import { deleteTvBroadcast, updateTvBroadcast } from "@/db/queries";
import {
  formatZodIssues,
  handleRouteError,
  jsonError,
  jsonOk,
  optionalHttpUrlSchema,
  parseJsonBody,
} from "../../_helpers";

const updateTvBroadcastSchema = z
  .object({
    raceId: z.number().int().positive().nullable().optional(),
    raceNameFallback: z.string().trim().max(200).nullable().optional(),
    stageId: z.number().int().positive().nullable().optional(),
    countryCode: z.string().trim().min(2).max(3).optional(),
    countryName: z.string().trim().max(100).nullable().optional(),
    broadcaster: z.string().trim().min(1).max(160).optional(),
    accessType: z.enum(["free", "pay", "stream", "freemium"]).optional(),
    startTimeUtc: z.string().trim().max(64).nullable().optional(),
    endTimeUtc: z.string().trim().max(64).nullable().optional(),
    date: z
      .string()
      .trim()
      .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format")
      .optional(),
    streamUrl: optionalHttpUrlSchema,
    guideUrl: optionalHttpUrlSchema,
    notes: z.string().trim().max(1000).nullable().optional(),
  })
  .strict();

function parsePositiveId(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
}

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const id = parsePositiveId(rawId);
    if (id === null) {
      return jsonError("Invalid TV broadcast ID", 400);
    }

    const body = await parseJsonBody(request);
    if (!body.ok) return body.response;

    const parsed = updateTvBroadcastSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(
        "Invalid TV broadcast update payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const updated = updateTvBroadcast(id, parsed.data);
    if (!updated) {
      return jsonError("TV broadcast not found", 404);
    }

    return jsonOk(updated);
  } catch (error) {
    return handleRouteError(error, "Failed to update TV broadcast");
  }
}

export async function DELETE(
  _request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: rawId } = await params;
    const id = parsePositiveId(rawId);
    if (id === null) {
      return jsonError("Invalid TV broadcast ID", 400);
    }

    const deleted = deleteTvBroadcast(id);
    if (!deleted) {
      return jsonError("TV broadcast not found", 404);
    }

    return jsonOk({ deleted: true, id });
  } catch (error) {
    return handleRouteError(error, "Failed to delete TV broadcast");
  }
}
