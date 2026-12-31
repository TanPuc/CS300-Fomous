import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

vi.mock("@/lib/current-user", () => ({
  requireCurrentDbUser: vi.fn(),
}));
vi.mock("@/lib/google-calendar", () => ({
  createGoogleCalendarEvent: vi.fn(),
  getValidGoogleAccessToken: vi.fn(),
}));
vi.mock("@/database/repositories/events", () => ({
  findEventById: vi.fn(),
  findEventBySlug: vi.fn(),
}));
vi.mock("@/database/repositories/event-registrations", () => ({
  upsertEventRegistration: vi.fn(),
  cancelEventRegistration: vi.fn(),
}));
vi.mock("@/database/repositories/calendar-connections", () => ({
  findCalendarConnectionCredentialsByUserAndProvider: vi.fn(),
}));
vi.mock("@/database/repositories/calendar-event-links", () => ({
  createCalendarEventLink: vi.fn(),
  findCalendarEventLink: vi.fn(),
  updateCalendarEventLink: vi.fn(),
}));

import { POST, DELETE } from "@/app/api/events/register/route";
import { requireCurrentDbUser } from "@/lib/current-user";
import { findEventById, findEventBySlug } from "@/database/repositories/events";
import { upsertEventRegistration, cancelEventRegistration } from "@/database/repositories/event-registrations";
import { findCalendarConnectionCredentialsByUserAndProvider } from "@/database/repositories/calendar-connections";
import { findCalendarEventLink, createCalendarEventLink, updateCalendarEventLink } from "@/database/repositories/calendar-event-links";
import { createGoogleCalendarEvent, getValidGoogleAccessToken } from "@/lib/google-calendar";

const dbUser = { id: "user-1", email: "u@test.com" };
const dbEvent = {
  id: "11111111-1111-4111-8111-111111111111",
  slug: "intro-to-git",
  title: "Intro to Git",
  description: "desc",
  locationName: "Room B4.12",
  locationAddress: null,
  meetingUrl: null,
  startAt: new Date(Date.now() + 7 * 86_400_000),
  endAt: new Date(Date.now() + 7 * 86_400_000 + 2 * 3_600_000),
};

describe("/api/events/register", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    vi.mocked(requireCurrentDbUser).mockResolvedValue(dbUser as never);
    vi.mocked(upsertEventRegistration).mockResolvedValue({} as never);
    vi.mocked(cancelEventRegistration).mockResolvedValue({} as never);
  });
  afterEach(() => vi.restoreAllMocks());

  const registration = (body: object) => POST(new NextRequest("http://localhost/api/events/register", {
    method: "POST",
    body: JSON.stringify(body),
    headers: { "content-type": "application/json" },
  }));

  it("creates a provider entry with the requested reminder and stores the returned identifier", async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...dbEvent, locationName: null, locationAddress: "Campus North" } as never);
    vi.mocked(findCalendarConnectionCredentialsByUserAndProvider).mockResolvedValue({ id: "connection-1" } as never);
    vi.mocked(findCalendarEventLink).mockResolvedValue(null);
    vi.mocked(getValidGoogleAccessToken).mockResolvedValue("access-token");
    vi.mocked(createGoogleCalendarEvent).mockResolvedValue({ id: "provider-1", htmlLink: "https://calendar.google.com/event?eid=provider-1" });
    const result = await registration({ eventId: dbEvent.id, syncCalendar: true, reminder: "both" });
    expect(await result.json()).toEqual({
      registered: true, syncStatus: "SYNCED", calendarEventUrl: "https://calendar.google.com/event?eid=provider-1",
    });
    expect(createGoogleCalendarEvent).toHaveBeenCalledWith(expect.objectContaining({
      accessToken: "access-token", reminder: "both", location: "Campus North",
      startIso: dbEvent.startAt.toISOString(), endIso: dbEvent.endAt.toISOString(),
    }));
    expect(createCalendarEventLink).toHaveBeenCalledWith(expect.objectContaining({
      eventId: dbEvent.id, connectionId: "connection-1", providerEventId: "provider-1", syncStatus: "synced",
    }));
  });

  it("retains the local registration and updates an existing failed link on retry", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(findEventById).mockResolvedValue(dbEvent as never);
    vi.mocked(findCalendarConnectionCredentialsByUserAndProvider).mockResolvedValue({ id: "connection-1" } as never);
    vi.mocked(findCalendarEventLink).mockResolvedValue({ id: "link-1", syncStatus: "failed" } as never);
    vi.mocked(getValidGoogleAccessToken).mockResolvedValue("access-token");
    vi.mocked(createGoogleCalendarEvent).mockRejectedValueOnce(new Error("Calendar unavailable"))
      .mockResolvedValueOnce({ id: "provider-1", htmlLink: "https://calendar.google.com/event?eid=provider-1" });
    const body = { eventId: dbEvent.id, syncCalendar: true };
    expect(await (await registration(body)).json()).toEqual({ registered: true, syncStatus: "FAILED" });
    expect(upsertEventRegistration).toHaveBeenCalledWith(dbUser.id, dbEvent.id);
    expect(updateCalendarEventLink).toHaveBeenCalledWith("link-1", { syncStatus: "failed", lastError: "Calendar unavailable" });
    expect(await (await registration(body)).json()).toMatchObject({ syncStatus: "SYNCED" });
    expect(updateCalendarEventLink).toHaveBeenLastCalledWith("link-1", expect.objectContaining({
      syncStatus: "synced", providerEventId: "provider-1", lastError: null,
    }));
    expect(createCalendarEventLink).not.toHaveBeenCalled();
  });

  it("returns validation failures for missing or unknown events without changing registrations", async () => {
    vi.mocked(findEventBySlug).mockResolvedValue(null);
    expect((await registration({})).status).toBe(400);
    expect((await registration({ eventId: "missing" })).status).toBe(404);
    expect(upsertEventRegistration).not.toHaveBeenCalled();
    const cancel = (event = "") => DELETE(new NextRequest(`http://localhost/api/events/register?eventId=${event}`, { method: "DELETE" }));
    expect((await cancel()).status).toBe(400);
    expect((await cancel("missing")).status).toBe(404);
    expect(cancelEventRegistration).not.toHaveBeenCalled();
  });

  it("POST returns 401 when unauthenticated", async () => {
    vi.mocked(requireCurrentDbUser).mockRejectedValue(new Error("UNAUTHENTICATED"));

    const req = new NextRequest("http://localhost/api/events/register", {
      method: "POST",
      body: JSON.stringify({ eventId: "intro-to-git", syncCalendar: false }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    expect(res.status).toBe(401);
  });

  it("POST registers without sync (slug lookup, no UUID query)", async () => {
    vi.mocked(findEventBySlug).mockResolvedValue(dbEvent as never);

    const req = new NextRequest("http://localhost/api/events/register", {
      method: "POST",
      body: JSON.stringify({ eventId: "intro-to-git", syncCalendar: false }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ registered: true, syncStatus: "SKIPPED" });
    expect(findEventById).not.toHaveBeenCalled();
    expect(findEventBySlug).toHaveBeenCalledWith("intro-to-git");
    expect(upsertEventRegistration).toHaveBeenCalledWith("user-1", dbEvent.id);
  });

  it("POST returns NOT_LINKED when sync requested but no Google connection", async () => {
    vi.mocked(findEventById).mockResolvedValue(dbEvent as never);
    vi.mocked(findCalendarConnectionCredentialsByUserAndProvider).mockResolvedValue(null);

    const req = new NextRequest("http://localhost/api/events/register", {
      method: "POST",
      body: JSON.stringify({ eventId: dbEvent.id, syncCalendar: true, reminder: "1_hour" }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ registered: true, syncStatus: "FAILED", reason: "NOT_LINKED" });
    expect(upsertEventRegistration).toHaveBeenCalledWith("user-1", dbEvent.id);
    expect(findEventBySlug).not.toHaveBeenCalled();
  });

  it("POST saves registration without contacting Google when the schedule is missing", async () => {
    vi.mocked(findEventById).mockResolvedValue({ ...dbEvent, endAt: null } as never);
    const req = new NextRequest("http://localhost/api/events/register", {
      method: "POST",
      body: JSON.stringify({ eventId: dbEvent.id, syncCalendar: true }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      registered: true,
      syncStatus: "FAILED",
      reason: "SCHEDULE_UNAVAILABLE",
    });
    expect(upsertEventRegistration).toHaveBeenCalledWith("user-1", dbEvent.id);
    expect(findCalendarConnectionCredentialsByUserAndProvider).not.toHaveBeenCalled();
    expect(createGoogleCalendarEvent).not.toHaveBeenCalled();
  });

  it("POST does not create duplicate Google event when already synced", async () => {
    vi.mocked(findEventById).mockResolvedValue(dbEvent as never);
    vi.mocked(findCalendarConnectionCredentialsByUserAndProvider).mockResolvedValue({
      id: "conn-1",
      accessToken: "tok",
      refreshToken: "ref",
      tokenExpiresAt: new Date(Date.now() + 3600_000),
    } as never);
    vi.mocked(findCalendarEventLink).mockResolvedValue({
      id: "link-1",
      providerEventId: "g-123",
      syncStatus: "synced",
    } as never);

    const req = new NextRequest("http://localhost/api/events/register", {
      method: "POST",
      body: JSON.stringify({ eventId: dbEvent.id, syncCalendar: true, reminder: "1_hour" }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body.syncStatus).toBe("SYNCED");
    expect(createGoogleCalendarEvent).not.toHaveBeenCalled();
    expect(getValidGoogleAccessToken).not.toHaveBeenCalled();
    expect(createCalendarEventLink).not.toHaveBeenCalled();
  });

  it("POST rejects registration and sync for an ended event", async () => {
    vi.mocked(findEventById).mockResolvedValue({
      ...dbEvent,
      startAt: new Date(Date.now() - 3 * 3_600_000),
      endAt: new Date(Date.now() - 3_600_000),
    } as never);
    const req = new NextRequest("http://localhost/api/events/register", {
      method: "POST",
      body: JSON.stringify({ eventId: dbEvent.id, syncCalendar: true }),
      headers: { "content-type": "application/json" },
    });

    const res = await POST(req);
    const body = await res.json();

    expect(res.status).toBe(409);
    expect(body).toEqual({
      error: "This event has ended and cannot be added to your calendar.",
      code: "EVENT_ENDED",
    });
    expect(upsertEventRegistration).not.toHaveBeenCalled();
    expect(createGoogleCalendarEvent).not.toHaveBeenCalled();
  });

  it("DELETE cancels registration by slug", async () => {
    vi.mocked(findEventBySlug).mockResolvedValue(dbEvent as never);

    const req = new NextRequest("http://localhost/api/events/register?eventId=intro-to-git", {
      method: "DELETE",
    });

    const res = await DELETE(req);
    const body = await res.json();

    expect(res.status).toBe(200);
    expect(body).toEqual({ cancelled: true });
    expect(findEventById).not.toHaveBeenCalled();
    expect(cancelEventRegistration).toHaveBeenCalledWith("user-1", dbEvent.id);
  });
});
