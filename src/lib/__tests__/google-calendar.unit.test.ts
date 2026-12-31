import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/database/repositories/calendar-connections", () => ({
  updateCalendarConnection: vi.fn(),
}));

import { createGoogleCalendarEvent, deleteGoogleCalendarEvent, getValidGoogleAccessToken, patchGoogleCalendarEvent } from "@/lib/google-calendar";
import { updateCalendarConnection } from "@/database/repositories/calendar-connections";

describe("google-calendar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubEnv("GOOGLE_CLIENT_ID", "gid");
    vi.stubEnv("GOOGLE_CLIENT_SECRET", "gsecret");
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("builds Google Calendar event payload with reminder", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ id: "gcal-1", htmlLink: "https://calendar.google.com/event?eid=1" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await createGoogleCalendarEvent({
      accessToken: "token-1",
      title: "Intro to Git",
      location: "Room B4.12",
      description: "desc",
      startIso: "2026-12-05T02:00:00.000Z",
      endIso: "2026-12-05T04:30:00.000Z",
      reminder: "both",
    });

    expect(result.id).toBe("gcal-1");
    expect(fetchMock).toHaveBeenCalledOnce();
    const [url, options] = fetchMock.mock.calls[0] as [string, RequestInit];
    expect(url).toContain("/calendars/primary/events");
    const body = JSON.parse(String(options.body));
    expect(body.summary).toBe("Intro to Git");
    expect(body.location).toBe("Room B4.12");
    expect(body.start).toEqual({ dateTime: "2026-12-05T02:00:00.000Z" });
    expect(body.reminders).toEqual({
      useDefault: false,
      overrides: [
        { method: "popup", minutes: 1440 },
        { method: "popup", minutes: 60 },
      ],
    });
  });

  it("refreshes expired access token and persists it", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ access_token: "new-token", expires_in: 3600 }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const token = await getValidGoogleAccessToken({
      id: "conn-1",
      accessToken: "old-token",
      refreshToken: "refresh-1",
      tokenExpiresAt: new Date(Date.now() - 60_000), // expired
    } as never);

    expect(token).toBe("new-token");
    expect(updateCalendarConnection).toHaveBeenCalledOnce();
    expect(vi.mocked(updateCalendarConnection).mock.calls[0][0]).toBe("conn-1");
    expect(vi.mocked(updateCalendarConnection).mock.calls[0][1]).toMatchObject({
      accessToken: "new-token",
    });
  });

  it("reports an expired credential that cannot refresh and keeps the old record", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ error: "invalid_grant" }, { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const expired = { id: "conn-1", accessToken: "old", tokenExpiresAt: new Date(0) };
    await expect(getValidGoogleAccessToken({ ...expired, refreshToken: null } as never)).rejects.toThrow("missing a refresh token");
    expect(fetchMock).not.toHaveBeenCalled();
    await expect(getValidGoogleAccessToken({ ...expired, refreshToken: "expired-refresh" } as never))
      .rejects.toThrow("Failed to refresh Google access token");
    expect(updateCalendarConnection).not.toHaveBeenCalled();
  });

  it("updates the provider event with encoded identifiers and clears an empty venue", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ id: "event id" }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(patchGoogleCalendarEvent({
      accessToken: "test-token", providerCalendarId: "campus/team", providerEventId: "event id",
      title: "Updated venue", location: null, startIso: "2099-01-01T10:00:00Z", endIso: "2099-01-01T11:00:00Z",
    })).resolves.toEqual({ id: "event id" });
    const [url, args] = fetchMock.mock.calls[0];
    expect(url).toContain("/calendars/campus%2Fteam/events/event%20id");
    expect(args.method).toBe("PATCH");
    expect(JSON.parse(args.body)).toMatchObject({ summary: "Updated venue", location: "" });
  });

  it("treats an already-deleted event as success and reports other provider errors", async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 410 }))
      .mockResolvedValueOnce(new Response("Provider unavailable", { status: 503 }));
    vi.stubGlobal("fetch", fetchMock);
    const target = { accessToken: "fixture-token", providerEventId: "event-1" };
    await expect(deleteGoogleCalendarEvent(target)).resolves.toBeUndefined();
    await expect(deleteGoogleCalendarEvent(target)).rejects.toThrow("Google Calendar DELETE (503): Provider unavailable");
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining("/calendars/primary/events/event-1"), expect.objectContaining({ method: "DELETE" }));
  });
});
