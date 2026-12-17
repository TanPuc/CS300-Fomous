import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("server-only", () => ({}));

const mocks = vi.hoisted(() => ({
  getAuthContext: vi.fn(),
  listUserNotifications: vi.fn(),
  countUnreadNotifications: vi.fn(),
  markAllNotificationsRead: vi.fn(),
  markNotificationRead: vi.fn(),
}));

vi.mock("@/lib/current-user", () => ({
  getAuthContext: mocks.getAuthContext,
}));

vi.mock("@/database", () => ({
  listUserNotifications: mocks.listUserNotifications,
  countUnreadNotifications: mocks.countUnreadNotifications,
  markAllNotificationsRead: mocks.markAllNotificationsRead,
  markNotificationRead: mocks.markNotificationRead,
}));

import {
  GET as listNotificationsRoute,
  PATCH as markAllReadRoute,
} from "@/app/api/notifications/route";
import { PATCH as markOneReadRoute } from "@/app/api/notifications/[id]/route";

const USER_ID = "11111111-1111-4111-8111-111111111111";
const NOTIF_ID = "22222222-2222-4222-8222-222222222222";

function asStudent() {
  mocks.getAuthContext.mockResolvedValue({
    status: "active",
    role: "student",
    user: {
      id: USER_ID,
      email: "student@hcmus.edu.vn",
      fullName: "HCMUS Student",
      role: "student",
      active: true,
    },
    identity: { sub: "auth0|stu" },
    sessionCreatedAt: 1700000000,
  });
}

beforeEach(() => {
  vi.resetAllMocks();
  mocks.getAuthContext.mockResolvedValue({ status: "guest", role: "guest" });
});

describe("Notifications API routes", () => {
  it("requires authentication for listing and marking notifications", async () => {
    const getRes = await listNotificationsRoute(
      new NextRequest("http://localhost/api/notifications"),
    );
    expect(getRes.status).toBe(401);
    expect(getRes.headers.get("cache-control")).toBe("private, no-store");

    const patchAllRes = await markAllReadRoute(
      new NextRequest("http://localhost/api/notifications", { method: "PATCH" }),
    );
    expect(patchAllRes.status).toBe(401);

    const patchOneRes = await markOneReadRoute(
      new NextRequest(`http://localhost/api/notifications/${NOTIF_ID}`, {
        method: "PATCH",
      }),
      { params: Promise.resolve({ id: NOTIF_ID }) },
    );
    expect(patchOneRes.status).toBe(401);
  });

  it("lists notifications with unreadCount and clamps limit to [1, 50]", async () => {
    asStudent();
    const createdAt = new Date("2026-12-15T10:00:00.000Z");
    mocks.listUserNotifications.mockResolvedValueOnce([
      {
        id: NOTIF_ID,
        type: "event_published",
        title: "New workshop",
        body: "Hall I",
        href: "/events/workshop",
        clubId: null,
        eventId: null,
        readAt: null,
        createdAt,
      },
    ]);
    mocks.countUnreadNotifications.mockResolvedValueOnce(4);

    const res = await listNotificationsRoute(
      new NextRequest("http://localhost/api/notifications?unreadOnly=true&limit=999"),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("private, no-store");
    expect(mocks.listUserNotifications).toHaveBeenCalledWith(USER_ID, {
      limit: 50,
      unreadOnly: true,
    });
    const body = await res.json();
    expect(body.meta.unreadCount).toBe(4);
    expect(body.data[0].createdAt).toBe(createdAt.toISOString());
    expect(body.data[0].readAt).toBeNull();
  });

  it("marks all notifications read and validates single notification read transitions", async () => {
    asStudent();
    mocks.markAllNotificationsRead.mockResolvedValueOnce(3);

    const allRes = await markAllReadRoute(
      new NextRequest("http://localhost/api/notifications", { method: "PATCH" }),
    );
    expect(allRes.status).toBe(200);
    expect(await allRes.json()).toEqual({ markedCount: 3, unreadCount: 0 });

    const invalidRes = await markOneReadRoute(
      new NextRequest("http://localhost/api/notifications/not-a-uuid", {
        method: "PATCH",
      }),
      { params: Promise.resolve({ id: "not-a-uuid" }) },
    );
    expect(invalidRes.status).toBe(400);

    mocks.markNotificationRead.mockResolvedValueOnce(null);
    const missingRes = await markOneReadRoute(
      new NextRequest(`http://localhost/api/notifications/${NOTIF_ID}`, {
        method: "PATCH",
      }),
      { params: Promise.resolve({ id: NOTIF_ID }) },
    );
    expect(missingRes.status).toBe(404);

    const readAt = new Date("2026-12-15T12:00:00.000Z");
    mocks.markNotificationRead.mockResolvedValueOnce({ id: NOTIF_ID, readAt });
    mocks.countUnreadNotifications.mockResolvedValueOnce(1);

    const okRes = await markOneReadRoute(
      new NextRequest(`http://localhost/api/notifications/${NOTIF_ID}`, {
        method: "PATCH",
      }),
      { params: Promise.resolve({ id: NOTIF_ID }) },
    );
    expect(okRes.status).toBe(200);
    expect(await okRes.json()).toEqual({
      data: { id: NOTIF_ID, readAt: readAt.toISOString() },
      unreadCount: 1,
    });
  });
});
