import type { NextRequest } from "next/server";
import type {
  FeedQueueBucketFilter,
  FeedQueueSortKey,
} from "@/database/repositories/feed-extracted-events";
import { requireApiRole } from "@/server/authorization";
import { FeedReviewService } from "@/server/feed/feedReviewService";
import { mapFeedRouteError } from "@/server/feed/routeErrors";
import { privateJsonOk } from "@/server/http";

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : fallback;
}

const VALID_STATUSES = new Set<FeedQueueBucketFilter>([
  "pending",
  "needs_attention",
  "approved",
  "rejected",
  "non_events",
  "all",
]);

const VALID_SORTS = new Set<FeedQueueSortKey>([
  "newest",
  "oldest",
  "start_soonest",
]);

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  try {
    const sp = request.nextUrl.searchParams;
    const rawStatus = sp.get("status") ?? "pending";
    const status: FeedQueueBucketFilter = VALID_STATUSES.has(
      rawStatus as FeedQueueBucketFilter,
    )
      ? (rawStatus as FeedQueueBucketFilter)
      : "pending";

    const rawSort = sp.get("sort") ?? "newest";
    const sort: FeedQueueSortKey = VALID_SORTS.has(rawSort as FeedQueueSortKey)
      ? (rawSort as FeedQueueSortKey)
      : "newest";

    const result = await FeedReviewService.listQueue({
      status,
      sourceSite: sp.get("sourceSite") ?? undefined,
      search: sp.get("search") ?? undefined,
      sort,
      page: parsePositiveInt(sp.get("page"), 1),
      limit: Math.min(parsePositiveInt(sp.get("limit"), 15), 50),
    });

    return privateJsonOk(result, 200);
  } catch (error) {
    return mapFeedRouteError(error, "GET /api/admin/feed/items");
  }
}
