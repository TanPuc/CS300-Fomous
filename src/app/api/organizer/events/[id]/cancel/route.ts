import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  let reason: string | undefined;
  try {
    const body = (await request.json()) as { reason?: string } | null;
    if (body && typeof body.reason === "string") {
      reason = body.reason;
    }
  } catch {
    // Optional body.
  }

  try {
    const result = await EventManagementService.cancelManagedEvent(
      auth.context.user,
      id,
      { reason, requireReason: false },
    );
    return privateJsonOk(
      { data: result.event, affectedCalendarLinks: result.affectedCalendarLinks },
      200,
    );
  } catch (error) {
    return mapEventManagementError(
      error,
      "POST /api/organizer/events/[id]/cancel",
    );
  }
}
