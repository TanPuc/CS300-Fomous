import { NextRequest } from "next/server";
import { isDatabaseAccessError } from "@/server/error";
import { EventService } from "@/server/event/eventService";
import { handleOptions, jsonError, jsonOk } from "@/server/http";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const { id } = await context.params;
    const trimmed = id?.trim();

    if (!trimmed) {
      return jsonError(
        400,
        "INVALID_EVENT_IDENTIFIER",
        "Event identifier is required.",
        request,
      );
    }

    const event = await EventService.getPublicEventByIdOrSlug(trimmed);
    if (!event) {
      return jsonError(
        404,
        "EVENT_NOT_FOUND",
        "The requested event could not be found.",
        request,
      );
    }

    return jsonOk({ data: event }, 200, request);
  } catch (error) {
    if (isDatabaseAccessError(error)) {
      console.error("[GET /api/events/[id]] Database error:", error);
      return jsonError(
        500,
        "DATABASE_UNAVAILABLE",
        "Unable to access the events database.",
        request,
      );
    }

    console.error("[GET /api/events/[id]] Unexpected error:", error);
    return jsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "An unexpected error occurred while loading event details.",
      request,
    );
  }
}
