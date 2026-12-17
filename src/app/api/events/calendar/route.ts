import type { NextRequest } from "next/server";
import { calendarPeriod, midnight, validDate } from "@/lib/events/calendar";
import { EventService } from "@/server/event/eventService";
import { handleOptions, jsonError, jsonOk } from "@/server/http";

export const OPTIONS = handleOptions;

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const date = params.get("date");
  const view = params.get("view") ?? "month";
  if (
    !validDate(date) ||
    (view !== "month" && view !== "week" && view !== "day")
  ) {
    return jsonError(
      400,
      "INVALID_QUERY",
      "Choose a valid calendar date and view.",
      request,
    );
  }
  try {
    const { start, end } = calendarPeriod(date, view);
    const data = await EventService.getCalendarWindow(
      new Date(midnight(start)),
      new Date(midnight(end)),
    );
    return jsonOk({ data }, 200, request);
  } catch (error) {
    console.error("[GET /api/events/calendar]", error);
    return jsonError(
      500,
      "DATABASE_UNAVAILABLE",
      "Unable to load the event calendar.",
      request,
    );
  }
}
