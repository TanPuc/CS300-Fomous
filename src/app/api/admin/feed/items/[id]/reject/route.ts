import type { NextRequest } from "next/server";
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

  let body: { reason?: string | null };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    body = {};
  }

  try {
    const detail = await FeedReviewService.rejectItem(
      id,
      auth.context.user,
      body.reason,
    );
    return privateJsonOk({ data: detail }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "POST /api/admin/feed/items/[id]/reject");
  }
}
