import type { NextRequest } from "next/server";
import {
  countUnreadNotifications,
  listUserNotifications,
  markAllNotificationsRead,
} from "@/database";
import { requireApiRole } from "@/server/authorization";
import { privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const sp = request.nextUrl.searchParams;
  const unreadOnly = sp.get("unreadOnly") === "true";
  const rawLimit = Number(sp.get("limit") ?? "20");
  const limit = Number.isFinite(rawLimit)
    ? Math.min(Math.max(Math.floor(rawLimit), 1), 50)
    : 20;

  const [items, unreadCount] = await Promise.all([
    listUserNotifications(auth.context.user.id, { limit, unreadOnly }),
    countUnreadNotifications(auth.context.user.id),
  ]);

  return privateJsonOk(
    {
      data: items.map((n) => ({
        id: n.id,
        type: n.type,
        title: n.title,
        body: n.body,
        href: n.href,
        clubId: n.clubId,
        eventId: n.eventId,
        readAt: n.readAt ? n.readAt.toISOString() : null,
        createdAt: n.createdAt.toISOString(),
      })),
      meta: { unreadCount },
    },
    200,
  );
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const markedCount = await markAllNotificationsRead(auth.context.user.id);
  return privateJsonOk({ markedCount, unreadCount: 0 }, 200);
}
