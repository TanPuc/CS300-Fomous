import type { NextRequest } from "next/server";
import type { FeedReviewEditPayload } from "@/lib/feed/types";
import { requireApiRole } from "@/server/authorization";
import { isUuid } from "@/server/event/eventService";
import { FeedReviewService } from "@/server/feed/feedReviewService";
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
    return privateJsonError(400, "INVALID_FEED_ITEM_ID", "Invalid feed item identifier.");
  }

  let body: { mode?: string; edits?: FeedReviewEditPayload };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  const mode = body.mode === "draft" ? "draft" : "publish";

  try {
    const result = await FeedReviewService.approveItem(id, auth.context.user, {
      mode,
      edits: body.edits,
    });
    return privateJsonOk(
      {
        data: result.detail,
        eventId: result.eventId,
        eventSlug: result.eventSlug,
      },
      200,
    );
  } catch (error) {
    return mapFeedRouteError(error, "POST /api/admin/feed/items/[id]/approve");
  }
}
