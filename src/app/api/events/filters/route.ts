import { NextRequest } from "next/server";
import { isDatabaseAccessError } from "@/server/error";
import { EventService } from "@/server/event/eventService";
import { handleOptions, jsonError, jsonOk } from "@/server/http";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(request: NextRequest) {
  try {
    const data = await EventService.getFilterOptions();
    return jsonOk({ data }, 200, request);
  } catch (error) {
    if (isDatabaseAccessError(error)) {
      console.error("[GET /api/events/filters] Database error:", error);
      return jsonError(
        500,
        "DATABASE_UNAVAILABLE",
        "Unable to access the events database.",
        request,
      );
    }

    console.error("[GET /api/events/filters] Unexpected error:", error);
    return jsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "An unexpected error occurred while loading event filters.",
      request,
    );
  }
}
