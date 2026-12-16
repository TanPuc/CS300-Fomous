import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  let body: { action?: string; reason?: string };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  if (body.action !== "cancel") {
    return privateJsonError(400, "UNSUPPORTED_ACTION", "Unsupported moderation action.");
  }

  try {
    const result = await EventManagementService.cancelManagedEvent(
      auth.context.user,
      id,
      { reason: body.reason, requireReason: true },
    );
    return privateJsonOk(
      {
        data: result.event,
        affectedCalendarLinks: result.affectedCalendarLinks,
        emailDelivery: result.emailDelivery,
      },
      200,
    );
  } catch (error) {
    return mapEventManagementError(error, "PATCH /api/admin/events/[id]");
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  let body: { reason?: string } = {};
  try {
    body = ((await request.json()) as { reason?: string } | null) ?? {};
  } catch {
    return privateJsonError(
      400,
      "VALIDATION_ERROR",
      "A moderation reason is required to delete an event.",
    );
  }

  try {
    const result = await EventManagementService.deleteManagedEvent(
      auth.context.user,
      id,
      { reason: body.reason, requireReason: true },
    );
    return privateJsonOk(
      { data: result, emailDelivery: result.emailDelivery },
      200,
    );
  } catch (error) {
    return mapEventManagementError(error, "DELETE /api/admin/events/[id]");
  }
}
