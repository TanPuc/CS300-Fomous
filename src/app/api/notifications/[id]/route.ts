import type { NextRequest } from "next/server";
import { countUnreadNotifications, markNotificationRead } from "@/database";
import { requireApiRole } from "@/server/authorization";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(
      400,
      "INVALID_NOTIFICATION_ID",
      "Invalid notification identifier.",
    );
  }

  const updated = await markNotificationRead(auth.context.user.id, id);
  if (!updated) {
    return privateJsonError(
      404,
      "NOTIFICATION_NOT_FOUND",
      "Notification not found.",
    );
  }

  const unreadCount = await countUnreadNotifications(auth.context.user.id);
  return privateJsonOk(
    {
      data: {
        id: updated.id,
        readAt: updated.readAt ? updated.readAt.toISOString() : null,
      },
      unreadCount,
    },
    200,
  );
}
