import { NextRequest } from "next/server";
import { getPublicViewer } from "@/lib/current-user";
import { isDatabaseAccessError } from "@/server/error";
import { handleOptions, jsonError, jsonOk } from "@/server/http";
import { listClubDirectory } from "@/server/subscriptions/subscriptionService";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(request: NextRequest) {
  try {
    const params = request.nextUrl.searchParams;
    const search = params.get("q") ?? undefined;
    const category = params.get("category") ?? undefined;
    const subscribedOnly = params.get("subscribedOnly") === "true";

    const rawPage = Number(params.get("page") ?? "1");
    const rawLimit = Number(params.get("limit") ?? "24");
    const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;
    const limit =
      Number.isFinite(rawLimit) && rawLimit > 0
        ? Math.min(Math.floor(rawLimit), 100)
        : 24;

    const viewer = await getPublicViewer();
    const viewerUserId =
      viewer.status === "active" ? viewer.user.id : undefined;

    const result = await listClubDirectory({
      search,
      category,
      subscribedOnly,
      viewerUserId,
      page,
      limit,
    });

    return jsonOk(result, 200, request);
  } catch (error) {
    if (isDatabaseAccessError(error)) {
      console.error("[GET /api/clubs] Database error:", error);
      return jsonError(
        500,
        "DATABASE_UNAVAILABLE",
        "Unable to access the clubs database.",
        request,
      );
    }

    console.error("[GET /api/clubs] Unexpected error:", error);
    return jsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "An unexpected error occurred while loading clubs.",
      request,
    );
  }
}
