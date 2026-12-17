import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; resourceId: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id, resourceId } = await context.params;
  if (!isUuid(id) || !isUuid(resourceId)) {
    return privateJsonError(400, "INVALID_IDENTIFIER", "Invalid identifier.");
  }

  try {
    await EventManagementService.removeManagedEventResource(
      auth.context.user,
      id,
      resourceId,
    );
    return privateJsonOk({ data: { id: resourceId, deleted: true } }, 200);
  } catch (error) {
    return mapEventManagementError(
      error,
      "DELETE /api/organizer/events/[id]/resources/[resourceId]",
    );
  }
}
