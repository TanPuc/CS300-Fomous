import { NextRequest } from "next/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { requireCurrentDbUser } from "@/lib/current-user";
import { findCalendarConnectionCredentialsByUserAndProvider, upsertCalendarConnection } from "@/database/repositories/calendar-connections";
import { GET as connect } from "./connect/route";
import { GET as callback } from "./callback/route";

vi.mock("server-only", () => ({}));
vi.mock("next/server", async (importOriginal) => ({
  ...await importOriginal<typeof import("next/server")>(),
  connection: vi.fn(),
}));
vi.mock("@/lib/current-user", () => ({ requireCurrentDbUser: vi.fn() }));
vi.mock("@/database/repositories/calendar-connections", () => ({
  findCalendarConnectionCredentialsByUserAndProvider: vi.fn(),
  upsertCalendarConnection: vi.fn(),
  updateCalendarConnection: vi.fn(),
}));

const appUrl = "https://fomous.example.test";
const eventId = "event-1";
const eventPath = "/events/robotics?view=grid";
const user = vi.mocked(requireCurrentDbUser);
const existingConnection = vi.mocked(findCalendarConnectionCredentialsByUserAndProvider);
const saveConnection = vi.mocked(upsertCalendarConnection);
const fetchProvider = vi.fn();

const request = (action: "connect" | "callback", params: Record<string, string>) =>
  new NextRequest(`${appUrl}/api/auth/google-calendar/${action}?${new URLSearchParams(params)}`);
const redirect = (response: Response) => new URL(response.headers.get("location")!);

async function startConnection() {
  const response = await connect(request("connect", { eventId, returnTo: eventPath }));
  expect(response.status).toBe(307);
  const destination = redirect(response);
  expect(destination.origin).toBe("https://accounts.google.com");
  expect(destination.searchParams.get("redirect_uri")).toBe(`${appUrl}/api/auth/google-calendar/callback`);
  expect(destination.searchParams.get("access_type")).toBe("offline");
  return destination.searchParams.get("state")!;
}

beforeEach(() => {
  vi.resetAllMocks();
  vi.stubEnv("AUTH0_SECRET", "fixture-secret");
  vi.stubEnv("GOOGLE_CLIENT_ID", "fixture-client");
  vi.stubEnv("GOOGLE_CLIENT_SECRET", "fixture-client-secret");
  vi.stubEnv("NEXT_PUBLIC_APP_URL", appUrl);
  vi.stubGlobal("fetch", fetchProvider);
  user.mockResolvedValue({ id: "student-1" } as Awaited<ReturnType<typeof requireCurrentDbUser>>);
});

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("Google Calendar connection routes", () => {
  it("preserves the event and return path when Google consent is declined", async () => {
    const state = await startConnection();
    const response = redirect(await callback(request("callback", { state, error: "access_denied" })));
    expect(response.pathname).toBe("/events/robotics");
    expect(Object.fromEntries(response.searchParams)).toEqual({
      view: "grid", calendarError: "access_denied", eventId,
    });
    expect(fetchProvider).not.toHaveBeenCalled();
    expect(saveConnection).not.toHaveBeenCalled();
  });

  it("exchanges a code and saves the provider account before redirecting the user", async () => {
    const state = await startConnection();
    fetchProvider.mockResolvedValueOnce(Response.json({ access_token: "new-access", refresh_token: "new-refresh", expires_in: 3600 }));
    fetchProvider.mockResolvedValueOnce(Response.json({ id: "google-account", email: "student@example.test" }));

    const response = redirect(await callback(request("callback", { state, code: "fixture-code" })));
    expect(response.pathname).toBe("/events/robotics");
    expect(Object.fromEntries(response.searchParams)).toEqual({ view: "grid", calendarLinked: "true", eventId });
    const [tokenUrl, tokenRequest] = fetchProvider.mock.calls[0];
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    expect(Object.fromEntries(tokenRequest.body)).toMatchObject({
      code: "fixture-code", grant_type: "authorization_code", redirect_uri: `${appUrl}/api/auth/google-calendar/callback`,
    });
    expect(saveConnection).toHaveBeenCalledWith(expect.objectContaining({
      userId: "student-1", provider: "google", providerAccountId: "google-account",
      accountEmail: "student@example.test", accessToken: "new-access", refreshToken: "new-refresh",
      revokedAt: null, tokenExpiresAt: expect.any(Date),
    }));
  });

  it("retains the existing refresh token when Google omits it on reconnection", async () => {
    const state = await startConnection();
    existingConnection.mockResolvedValue({ refreshToken: "existing-refresh" } as NonNullable<Awaited<ReturnType<typeof findCalendarConnectionCredentialsByUserAndProvider>>>);
    fetchProvider.mockResolvedValueOnce(Response.json({ access_token: "new-access", expires_in: 3600, scope: "calendar" }));
    fetchProvider.mockResolvedValueOnce(Response.json({ email: "student@example.test" }));

    const response = redirect(await callback(request("callback", { state, code: "fixture-code" })));
    expect(response.searchParams.get("calendarLinked")).toBe("true");
    expect(existingConnection).toHaveBeenCalledWith("student-1", "google", { includeRevoked: true });
    expect(saveConnection).toHaveBeenCalledWith(expect.objectContaining({
      providerAccountId: "student@example.test", refreshToken: "existing-refresh", scope: "calendar",
    }));
  });

  it("returns to the event if the provider rejects the token request", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const state = await startConnection();
    fetchProvider.mockResolvedValue(Response.json({ error: "invalid_grant" }, { status: 400 }));
    const response = redirect(await callback(request("callback", { state, code: "fixture-code" })));
    expect(response.pathname).toBe("/events/robotics");
    expect(response.searchParams.get("calendarError")).toBe("callback_failed");
    expect(saveConnection).not.toHaveBeenCalled();
  });

  it("sends guests to sign in and gives forbidden accounts a 403 response", async () => {
    const connectRequest = request("connect", { eventId, returnTo: eventPath });
    user.mockRejectedValueOnce(new Error("UNAUTHENTICATED"));
    const login = redirect(await connect(connectRequest));
    expect(login.pathname).toBe("/auth/login");
    expect(login.searchParams.get("returnTo")).toBe(connectRequest.nextUrl.pathname + connectRequest.nextUrl.search);
    user.mockRejectedValueOnce(new Error("FORBIDDEN"));
    expect((await connect(connectRequest)).status).toBe(403);
  });
});
