import { NextRequest } from "next/server";
import {
  isDatabaseAccessError,
  isInvalidQueryError,
  isPlatformUnAvailableError,
} from "@/server/error";
import { parseEventFilters } from "@/server/event/eventFilterQuery";
import { EventService } from "@/server/event/eventService";
import { handleOptions, jsonError, jsonOk } from "@/server/http";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(request: NextRequest) {
  try {
    const filters = parseEventFilters(request.nextUrl.searchParams);
    const result = await EventService.listPublicEvents(filters);
    return jsonOk(result, 200, request);
  } catch (error) {
    if (isInvalidQueryError(error)) {
      return jsonError(400, error.code, error.message, request);
    }

    if (isPlatformUnAvailableError(error)) {
      return jsonError(
        503,
        "PLATFORM_UNAVAILABLE",
        "The events platform is temporarily unavailable.",
        request,
      );
    }

    if (isDatabaseAccessError(error)) {
      console.error("[GET /api/events] Database error:", error);
      return jsonError(
        500,
        "DATABASE_UNAVAILABLE",
        "Unable to access the events database.",
        request,
      );
    }

    console.error("[GET /api/events] Unexpected error:", error);
    return jsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "An unexpected error occurred while loading events.",
      request,
    );
  }
}
