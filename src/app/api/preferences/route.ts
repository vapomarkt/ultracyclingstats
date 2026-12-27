import { NextRequest } from "next/server";
import { z } from "zod";
import { getPreferences, updatePreferences } from "@/db/queries";
import {
  formatZodIssues,
  handleRouteError,
  jsonError,
  jsonOk,
  parseJsonBody,
} from "../_helpers";

function isValidIanaTimezone(tz: string): boolean {
  try {
    Intl.DateTimeFormat("en-US", { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

const updatePreferencesSchema = z
  .object({
    language: z.enum(["de", "en"]).optional(),
    theme: z.enum(["system", "light", "dark"]).optional(),
    defaultTvCountry: z.string().trim().min(2).max(3).optional(),
    timezone: z
      .string()
      .trim()
      .min(1)
      .max(80)
      .refine(isValidIanaTimezone, { message: "Invalid IANA timezone" })
      .optional(),
    syncIntervalHours: z
      .union([
        z.number().int().min(1).max(168),
        z
          .string()
          .trim()
          .regex(/^\d+$/)
          .transform((v) => Number.parseInt(v, 10))
          .refine((n) => n >= 1 && n <= 168, {
            message: "Must be between 1 and 168",
          }),
      ])
      .optional(),
  })
  .strict();

export async function GET() {
  try {
    const prefs = getPreferences();
    return jsonOk(prefs);
  } catch (error) {
    return handleRouteError(error, "Failed to load preferences");
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const body = await parseJsonBody(request);
    if (!body.ok) return body.response;

    const parsed = updatePreferencesSchema.safeParse(body.data);
    if (!parsed.success) {
      return jsonError(
        "Invalid preferences payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const updated = updatePreferences(parsed.data);
    return jsonOk(updated);
  } catch (error) {
    return handleRouteError(error, "Failed to update preferences");
  }
}
