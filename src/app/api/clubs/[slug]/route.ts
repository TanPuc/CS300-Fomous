import { NextRequest } from "next/server";
import { getPublicViewer } from "@/lib/current-user";
import { isDatabaseAccessError } from "@/server/error";
import { handleOptions, jsonError, jsonOk } from "@/server/http";
import { getPublicClubProfile } from "@/server/subscriptions/subscriptionService";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ slug: string }> },
) {
  try {
    const { slug } = await context.params;
    const trimmed = slug?.trim();

    if (!trimmed) {
      return jsonError(
        400,
        "INVALID_CLUB_IDENTIFIER",
        "Club identifier is required.",
        request,
      );
    }

    const viewer = await getPublicViewer();
    const viewerUserId =
      viewer.status === "active" ? viewer.user.id : undefined;

    const profile = await getPublicClubProfile(trimmed, viewerUserId);
    if (!profile) {
      return jsonError(
        404,
        "CLUB_NOT_FOUND",
        "The requested club could not be found.",
        request,
      );
    }

    return jsonOk({ data: profile }, 200, request);
  } catch (error) {
    if (isDatabaseAccessError(error)) {
      console.error("[GET /api/clubs/[slug]] Database error:", error);
      return jsonError(
        500,
        "DATABASE_UNAVAILABLE",
        "Unable to access the clubs database.",
        request,
      );
    }

    console.error("[GET /api/clubs/[slug]] Unexpected error:", error);
    return jsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "An unexpected error occurred while loading club details.",
      request,
    );
  }
}
