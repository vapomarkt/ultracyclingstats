import { NextRequest } from "next/server";
import { z } from "zod";
import { getSyncStatus } from "@/db/queries";
import { isSyncRunning, runSync } from "@/lib/sources/sync-engine";
import {
  formatZodIssues,
  handleRouteError,
  jsonError,
  jsonOk,
} from "../../_helpers";

const triggerSyncSchema = z.object({
  sourceKey: z
    .enum([
      "all",
      "uci",
      "domestique",
      "cyclocross24",
      "firstcycling",
      "radsport-news",
    ])
    .optional()
    .default("all"),
  scope: z
    .enum([
      "full",
      "calendar",
      "results",
      "rankings",
      "tv",
      "live",
      "riders",
      "teams",
    ])
    .optional()
    .default("full"),
  async: z.boolean().optional().default(false),
});

export async function POST(request: NextRequest) {
  try {
    let rawBody: unknown = {};
    const contentLength = request.headers.get("content-length");
    if (contentLength !== "0") {
      const text = await request.text();
      if (text.trim().length > 0) {
        try {
          rawBody = JSON.parse(text);
        } catch {
          return jsonError("Invalid JSON request body", 400);
        }
      }
    }

    const parsed = triggerSyncSchema.safeParse(rawBody);
    if (!parsed.success) {
      return jsonError(
        "Invalid sync trigger payload",
        400,
        formatZodIssues(parsed.error)
      );
    }

    const { sourceKey, scope, async: runAsync } = parsed.data;

    if (runAsync) {
      if (isSyncRunning(sourceKey)) {
        return jsonOk(
          {
            started: false,
            alreadyRunning: true,
            sourceKey,
            scope,
            status: getSyncStatus(),
          },
          202
        );
      }

      void runSync({ sourceKey, scope }).catch((error) => {
        console.error(
          `[API /api/sync/trigger] Background sync failed (${sourceKey}/${scope}):`,
          error
        );
      });

      return jsonOk(
        {
          started: true,
          alreadyRunning: false,
          sourceKey,
          scope,
        },
        202
      );
    }

    const summary = await runSync({ sourceKey, scope });
    const status = getSyncStatus();

    return jsonOk({
      started: true,
      summary,
      status,
    });
  } catch (error) {
    return handleRouteError(error, "Failed to trigger data sync");
  }
}
