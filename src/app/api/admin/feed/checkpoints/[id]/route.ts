import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { isUuid } from "@/server/event/eventService";
import { FeedPipelineService } from "@/server/feed/feedPipelineService";
import { mapFeedRouteError } from "@/server/feed/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_CHECKPOINT_ID", "Invalid checkpoint identifier.");
  }

  let body: { isActive?: boolean; fetchTime?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const updated = await FeedPipelineService.updateCheckpoint(id, body);
    return privateJsonOk({ data: updated }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "PATCH /api/admin/feed/checkpoints/[id]");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_CHECKPOINT_ID", "Invalid checkpoint identifier.");
  }

  try {
    await FeedPipelineService.deleteCheckpoint(id);
    return privateJsonOk({ deleted: true }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "DELETE /api/admin/feed/checkpoints/[id]");
  }
}
