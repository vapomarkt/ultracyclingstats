import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

export const NO_STORE_HEADERS = {
  "Cache-Control": "no-store, max-age=0",
} as const;

export function jsonOk<T>(data: T, status = 200): NextResponse {
  return NextResponse.json(data, {
    status,
    headers: NO_STORE_HEADERS,
  });
}

export function jsonError(
  message: string,
  status = 400,
  details?: unknown
): NextResponse {
  return NextResponse.json(
    {
      error: message,
      ...(details !== undefined ? { details } : {}),
    },
    {
      status,
      headers: NO_STORE_HEADERS,
    }
  );
}

export function formatZodIssues(error: z.ZodError): Array<{
  path: string;
  message: string;
}> {
  return error.issues.map((issue) => ({
    path: issue.path.join("."),
    message: issue.message,
  }));
}

export function handleRouteError(
  error: unknown,
  fallbackMessage = "Internal server error"
): NextResponse {
  if (error instanceof z.ZodError) {
    return jsonError("Validation failed", 400, formatZodIssues(error));
  }
  console.error(`[API Error] ${fallbackMessage}:`, error);
  return jsonError(fallbackMessage, 500);
}

export function parseOptionalString(
  val: string | null
): string | undefined {
  if (val === null) return undefined;
  const trimmed = val.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function parseOptionalInt(val: string | null): number | undefined {
  if (val === null) return undefined;
  const trimmed = val.trim();
  if (!/^-?\d+$/.test(trimmed)) return undefined;
  const parsed = Number.parseInt(trimmed, 10);
  return Number.isSafeInteger(parsed) ? parsed : undefined;
}

export function parseOptionalBool(val: string | null): boolean | undefined {
  if (val === null) return undefined;
  const lower = val.trim().toLowerCase();
  if (lower === "true" || lower === "1" || lower === "yes") return true;
  if (lower === "false" || lower === "0" || lower === "no") return false;
  return undefined;
}

export async function parseJsonBody(
  request: NextRequest
): Promise<
  { ok: true; data: unknown } | { ok: false; response: NextResponse }
> {
  try {
    const data: unknown = await request.json();
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      response: jsonError("Invalid JSON request body", 400),
    };
  }
}

/**
 * Accepts omitted, null, or empty string (coerced to null) or a valid http(s) URL.
 */
export const optionalHttpUrlSchema = z
  .string()
  .nullable()
  .transform((val) => {
    if (val === null) return null;
    const trimmed = val.trim();
    return trimmed.length === 0 ? null : trimmed;
  })
  .refine(
    (val) => {
      if (val === null) return true;
      try {
        const parsed = new URL(val);
        return parsed.protocol === "http:" || parsed.protocol === "https:";
      } catch {
        return false;
      }
    },
    { message: "Must be a valid http(s) URL" }
  )
  .optional();
