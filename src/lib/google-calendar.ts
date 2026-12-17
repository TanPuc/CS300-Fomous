import "server-only";

import { updateCalendarConnection } from "@/database/repositories/calendar-connections";
import type { CalendarConnectionCredentials } from "@/database/schema";
import type { ReminderOption } from "@/types/registration";

type GoogleTokenResponse = {
  access_token?: string;
  expires_in?: number;
  refresh_token?: string;
  scope?: string;
  token_type?: string;
  id_token?: string;
  error?: string;
  error_description?: string;
};

function getGoogleEnv() {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error("Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET");
  }
  return { clientId, clientSecret };
}

export function getAppUrl(requestOrigin?: string) {
  return (
    process.env.NEXT_PUBLIC_APP_URL?.replace(/\/$/, "") ||
    requestOrigin ||
    "http://localhost:3000"
  );
}

export async function getValidGoogleAccessToken(
  connection: CalendarConnectionCredentials,
): Promise<string> {
  if (connection.tokenExpiresAt.getTime() > Date.now() + 60_000) {
    return connection.accessToken;
  }

  if (!connection.refreshToken) {
    throw new Error("Google Calendar connection is missing a refresh token");
  }

  const { clientId, clientSecret } = getGoogleEnv();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: connection.refreshToken,
      grant_type: "refresh_token",
    }),
    cache: "no-store",
  });

  const data = (await res.json()) as GoogleTokenResponse;
  if (!res.ok || !data.access_token || !data.expires_in) {
    throw new Error("Failed to refresh Google access token");
  }

  await updateCalendarConnection(connection.id, {
    accessToken: data.access_token,
    tokenExpiresAt: new Date(Date.now() + data.expires_in * 1000),
    revokedAt: null,
  });

  return data.access_token;
}

export function buildGoogleReminders(reminder: ReminderOption) {
  switch (reminder) {
    case "1_day":
      return {
        useDefault: false,
        overrides: [{ method: "popup" as const, minutes: 1440 }],
      };
    case "1_hour":
      return {
        useDefault: false,
        overrides: [{ method: "popup" as const, minutes: 60 }],
      };
    case "both":
      return {
        useDefault: false,
        overrides: [
          { method: "popup" as const, minutes: 1440 },
          { method: "popup" as const, minutes: 60 },
        ],
      };
    case "none":
    default:
      return { useDefault: false, overrides: [] as const };
  }
}

export async function createGoogleCalendarEvent(params: {
  accessToken: string;
  title: string;
  location?: string;
  description?: string;
  startIso: string;
  endIso: string;
  reminder: ReminderOption;
}) {
  const response = await fetch(
    "https://www.googleapis.com/calendar/v3/calendars/primary/events",
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: params.title,
        location: params.location,
        description: params.description ?? "Registered via Fomous",
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
        reminders: buildGoogleReminders(params.reminder),
      }),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Google Calendar API (${response.status}): ${errText}`);
  }

  return (await response.json()) as { id: string; htmlLink: string };
}

export async function patchGoogleCalendarEvent(params: {
  accessToken: string;
  providerCalendarId?: string;
  providerEventId: string;
  title: string;
  location?: string | null;
  description?: string | null;
  startIso: string;
  endIso: string;
}) {
  const calendarId = encodeURIComponent(params.providerCalendarId || "primary");
  const eventId = encodeURIComponent(params.providerEventId);
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${eventId}`,
    {
      method: "PATCH",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        summary: params.title,
        location: params.location ?? "",
        description: params.description ?? "Registered via Fomous",
        start: { dateTime: params.startIso },
        end: { dateTime: params.endIso },
      }),
      cache: "no-store",
    },
  );

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Google Calendar PATCH (${response.status}): ${errText}`);
  }
  return response.json();
}

export async function deleteGoogleCalendarEvent(params: {
  accessToken: string;
  providerCalendarId?: string;
  providerEventId: string;
}) {
  const calendarId = encodeURIComponent(params.providerCalendarId || "primary");
  const eventId = encodeURIComponent(params.providerEventId);
  const response = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${calendarId}/events/${eventId}`,
    {
      method: "DELETE",
      headers: {
        Authorization: `Bearer ${params.accessToken}`,
      },
      cache: "no-store",
    },
  );

  if (!response.ok && response.status !== 404 && response.status !== 410) {
    const errText = await response.text().catch(() => "");
    throw new Error(`Google Calendar DELETE (${response.status}): ${errText}`);
  }
}

export async function exchangeGoogleCodeForTokens(params: {
  code: string;
  redirectUri: string;
}) {
  const { clientId, clientSecret } = getGoogleEnv();
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      code: params.code,
      redirect_uri: params.redirectUri,
      grant_type: "authorization_code",
    }),
    cache: "no-store",
  });

  const data = (await res.json()) as GoogleTokenResponse;
  if (!res.ok || !data.access_token || !data.expires_in) {
    throw new Error(
      data.error_description || data.error || "Failed to exchange Google OAuth code",
    );
  }
  return data;
}

export async function fetchGoogleUserInfo(accessToken: string) {
  const res = await fetch("https://www.googleapis.com/oauth2/v2/userinfo", {
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  if (!res.ok) {
    throw new Error("Failed to fetch Google user info");
  }
  return (await res.json()) as { id?: string; email?: string };
}
