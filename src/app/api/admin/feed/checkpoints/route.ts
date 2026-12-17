import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { FeedPipelineService } from "@/server/feed/feedPipelineService";
import { mapFeedRouteError } from "@/server/feed/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  try {
    const checkpoints = await FeedPipelineService.listCheckpoints();
    return privateJsonOk({ data: checkpoints }, 200);
  } catch (error) {
    return mapFeedRouteError(error, "GET /api/admin/feed/checkpoints");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  let body: { fetchTime?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const created = await FeedPipelineService.createCheckpoint(
      auth.context.user,
      body.fetchTime ?? "",
    );
    return privateJsonOk({ data: created }, 201);
  } catch (error) {
    return mapFeedRouteError(error, "POST /api/admin/feed/checkpoints");
  }
}
