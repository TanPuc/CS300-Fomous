import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  try {
    const [event, clubs, tags] = await Promise.all([
      EventManagementService.getManagedEventById(auth.context.user, id),
      EventManagementService.getManagedClubsForUser(auth.context.user),
      EventManagementService.getActivePlatformTags(),
    ]);
    return privateJsonOk({ data: event, clubs, tags }, 200);
  } catch (error) {
    return mapEventManagementError(error, "GET /api/organizer/events/[id]");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const result = await EventManagementService.updateManagedEvent(
      auth.context.user,
      id,
      body,
    );
    return privateJsonOk(
      { data: result.event, sideEffects: result.sideEffects },
      200,
    );
  } catch (error) {
    return mapEventManagementError(error, "PATCH /api/organizer/events/[id]");
  }
}

export async function DELETE(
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
    // Optional body on organizer DELETE.
  }

  try {
    const result = await EventManagementService.deleteManagedEvent(
      auth.context.user,
      id,
      { reason, requireReason: false },
    );
    return privateJsonOk({ data: result }, 200);
  } catch (error) {
    return mapEventManagementError(error, "DELETE /api/organizer/events/[id]");
  }
}
