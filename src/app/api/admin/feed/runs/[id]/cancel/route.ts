import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { isUuid } from "@/server/event/eventService";
import { FeedPipelineService } from "@/server/feed/feedPipelineService";
import { mapFeedRouteError } from "@/server/feed/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_RUN_ID", "Invalid feed run identifier.");
  }

  try {
    const run = await FeedPipelineService.cancelRun(id);
    return privateJsonOk({ data: run }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "POST /api/admin/feed/runs/[id]/cancel");
  }
}
