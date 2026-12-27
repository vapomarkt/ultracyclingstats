import { NextRequest } from "next/server";
import { z } from "zod";
import { createManualTvBroadcast, getTvSchedule } from "@/db/queries";
import {
  formatZodIssues,
  handleRouteError,
  jsonError,
  jsonOk,
  optionalHttpUrlSchema,
  parseJsonBody,
  parseOptionalBool,
  parseOptionalInt,
  parseOptionalString,
} from "../_helpers";

const createTvBroadcastSchema = z.object({
  raceId: z.number().int().positive().nullable().optional(),
  raceNameFallback: z.string().trim().max(200).nullable().optional(),
  stageId: z.number().int().positive().nullable().optional(),
  countryCode: z.string().trim().min(2).max(3),
  countryName: z.string().trim().max(100).nullable().optional(),
  broadcaster: z.string().trim().min(1, "Broadcaster is required").max(160),
  accessType: z
    .enum(["free", "pay", "stream", "freemium"])
    .optional()
    .default("pay"),
  startTimeUtc: z.string().trim().max(64).nullable().optional(),
  endTimeUtc: z.string().trim().max(64).nullable().optional(),
  date: z
    .string()
    .trim()
    .regex(/^\d{4}-\d{2}-\d{2}$/, "Date must be in YYYY-MM-DD format"),
  streamUrl: optionalHttpUrlSchema,
  guideUrl: optionalHttpUrlSchema,
  notes: z.string().trim().max(1000).nullable().optional(),
  source: z.string().trim().max(64).optional(),
});

export async function GET(request: NextRequest) {
  try {
    const sp = request.nextUrl.searchParams;
    const data = getTvSchedule({
      countryCode: parseOptionalString(sp.get("countryCode")),
      accessType: parseOptionalString(sp.get("accessType")),
      discipline: parseOptionalString(sp.get("discipline")),
      gender: parseOptionalString(sp.get("gender")),
      fromDate: parseOptionalString(sp.get("fromDate")),
      toDate: parseOptionalString(sp.get("toDate")),
      search: parseOptionalString(sp.get("search")),
      includePast: parseOptionalBool(sp.get("includePast")),
      raceId: parseOptionalInt(sp.get("raceId")),
      limit: parseOptionalInt(sp.get("limit")),
      offset: parseOptionalInt(sp.get("offset")),
    });
    return jsonOk(data);
  } catch (error) {
    return handleRouteError(error, "Failed to load TV schedule");
  }
}

export async function POST(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    if (!body.ok) return body.response;

    const parsed = createTvBroadcastSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(
        "Invalid TV broadcast payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const created = createManualTvBroadcast(parsed.data);
    return jsonOk(created, 201);
  } catch (error) {
    return handleRouteError(error, "Failed to create TV broadcast");
  }
}
