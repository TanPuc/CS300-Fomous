import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { FeedPipelineService } from "@/server/feed/feedPipelineService";
import { mapFeedRouteError } from "@/server/feed/routeErrors";
import { privateJsonOk } from "@/server/http";

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : fallback;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  try {
    const sp = request.nextUrl.searchParams;
    const result = await FeedPipelineService.listErrors({
      sourceSite: sp.get("sourceSite") ?? undefined,
      page: parsePositiveInt(sp.get("page"), 1),
      limit: Math.min(parsePositiveInt(sp.get("limit"), 20), 50),
    });
    return privateJsonOk(result, 200);
  } catch (error) {
    return mapFeedRouteError(error, "GET /api/admin/feed/errors");
  }
}
