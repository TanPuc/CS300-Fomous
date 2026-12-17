import { NextRequest } from "next/server";
import { isDatabaseAccessError } from "@/server/error";
import { EventService, isUuid } from "@/server/event/eventService";
import { handleOptions, jsonError, jsonOk } from "@/server/http";

export async function OPTIONS(request: NextRequest) {
  return handleOptions(request);
}

export async function GET(request: NextRequest) {
  try {
    const searchParams = request.nextUrl.searchParams;
    const eventId = searchParams.get("eventId")?.trim();
    const rawExcludeEventId = searchParams.get("excludeEventId")?.trim();

    let excludeEventId: string | undefined;
    if (rawExcludeEventId) {
      if (isUuid(rawExcludeEventId)) {
        excludeEventId = rawExcludeEventId;
      } else {
        const excludedTarget =
          await EventService.getPublicEventByIdOrSlug(rawExcludeEventId);
        excludeEventId = excludedTarget?.id;
      }
    }

    let startAt: Date | undefined;
    let endAt: Date | undefined;

    const rawStartAt = searchParams.get("startAt");
    const rawEndAt = searchParams.get("endAt");

    if (rawStartAt || rawEndAt) {
      if (!rawStartAt || !rawEndAt) {
        return jsonError(
          400,
          "INVALID_QUERY",
          "Both startAt and endAt must be provided together.",
          request,
        );
      }

      startAt = new Date(rawStartAt);
      endAt = new Date(rawEndAt);
      if (Number.isNaN(startAt.getTime()) || Number.isNaN(endAt.getTime())) {
        return jsonError(
          400,
          "INVALID_QUERY",
          "startAt and endAt must be valid ISO-8601 timestamps.",
          request,
        );
      }
    } else if (eventId) {
      const target = await EventService.getPublicEventByIdOrSlug(eventId);
      if (!target) {
        return jsonError(
          404,
          "EVENT_NOT_FOUND",
          "The reference event could not be found.",
          request,
        );
      }
      if (!target.startAt || !target.endAt) {
        return jsonOk({ data: [], meta: { total: 0 } }, 200, request);
      }
      startAt = new Date(target.startAt);
      endAt = new Date(target.endAt);
      excludeEventId ??= target.id;
    } else {
      return jsonError(
        400,
        "INVALID_QUERY",
        "Provide either startAt & endAt or eventId.",
        request,
      );
    }

    if (endAt <= startAt) {
      return jsonError(
        400,
        "INVALID_QUERY",
        "endAt must be strictly after startAt.",
        request,
      );
    }

    const data = await EventService.findConflictingEvents({
      startAt,
      endAt,
      excludeEventId,
    });

    return jsonOk(
      {
        data,
        meta: { total: data.length },
      },
      200,
      request,
    );
  } catch (error) {
    if (isDatabaseAccessError(error)) {
      console.error("[GET /api/events/conflicts] Database error:", error);
      return jsonError(
        500,
        "DATABASE_UNAVAILABLE",
        "Unable to access the events database.",
        request,
      );
    }

    console.error("[GET /api/events/conflicts] Unexpected error:", error);
    return jsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "An unexpected error occurred while checking event conflicts.",
      request,
    );
  }
}
