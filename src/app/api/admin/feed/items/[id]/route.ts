import type { NextRequest } from "next/server";
import type {
  FeedQueueBucketFilter,
  FeedQueueSortKey,
} from "@/database/repositories/feed-extracted-events";
import type { FeedReviewEditPayload } from "@/lib/feed/types";
import { requireApiRole } from "@/server/authorization";
import { isUuid } from "@/server/event/eventService";
import { FeedReviewService } from "@/server/feed/feedReviewService";
import { mapFeedRouteError } from "@/server/feed/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_FEED_ITEM_ID", "Invalid feed item identifier.");
  }

  try {
    const sp = request.nextUrl.searchParams;
    const detail = await FeedReviewService.getReviewDetail(id, {
      status: (sp.get("status") as FeedQueueBucketFilter | null) ?? "pending",
      sourceSite: sp.get("sourceSite") ?? undefined,
      search: sp.get("search") ?? undefined,
      sort: (sp.get("sort") as FeedQueueSortKey | null) ?? "newest",
    });
    return privateJsonOk({ data: detail }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "GET /api/admin/feed/items/[id]");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_FEED_ITEM_ID", "Invalid feed item identifier.");
  }

  let body: FeedReviewEditPayload;
  try {
    body = (await request.json()) as FeedReviewEditPayload;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const detail = await FeedReviewService.saveEdits(id, auth.context.user, body);
    return privateJsonOk({ data: detail }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "PATCH /api/admin/feed/items/[id]");
  }
}
