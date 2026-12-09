import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/database/repositories/calendar-connections", () => ({
  updateCalendarConnection: vi.fn(),
}));

import { createGoogleCalendarEvent, getValidGoogleAccessToken } from "@/lib/google-calendar";
import { updateCalendarConnection } from "@/database/repositories/calendar-connections";

describe("google-calendar", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.GOOGLE_CLIENT_ID = "gid";
    process.env.GOOGLE_CLIENT_SECRET = "gsecret";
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
});
