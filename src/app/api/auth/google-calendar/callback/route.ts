import { NextRequest, NextResponse } from "next/server";
import { requireCurrentDbUser } from "@/lib/current-user";
import { jsonError } from "@/server/http";
import {
  exchangeGoogleCodeForTokens,
  fetchGoogleUserInfo,
  getAppUrl,
} from "@/lib/google-calendar";
import {
  decodeGoogleOAuthState,
  sanitizeReturnTo,
} from "@/lib/google-oauth-state";
import {
  findCalendarConnectionCredentialsByUserAndProvider,
  upsertCalendarConnection,
} from "@/database/repositories/calendar-connections";

export async function GET(req: NextRequest) {
  const origin = getAppUrl(req.nextUrl.origin);
  const errorParam = req.nextUrl.searchParams.get("error");
  const code = req.nextUrl.searchParams.get("code");
  const stateParam = req.nextUrl.searchParams.get("state");

  let returnTo = "/";
  let eventId = "";

  try {
    if (!stateParam) throw new Error("Missing state");
    const state = decodeGoogleOAuthState(stateParam);
    returnTo = sanitizeReturnTo(state.returnTo);
    eventId = state.eventId;

    if (errorParam) {
      const url = new URL(returnTo, origin);
      url.searchParams.set("calendarError", errorParam);
      url.searchParams.set("eventId", eventId);
      return NextResponse.redirect(url);
    }

    if (!code) throw new Error("Missing code");

    const user = await requireCurrentDbUser(req);
    if (user.id !== state.uid) {
      throw new Error("User mismatch");
    }

    const redirectUri = `${origin}/api/auth/google-calendar/callback`;
    const tokens = await exchangeGoogleCodeForTokens({ code, redirectUri });
    const profile = await fetchGoogleUserInfo(tokens.access_token!);

    const existing = await findCalendarConnectionCredentialsByUserAndProvider(
      user.id,
      "google",
      { includeRevoked: true },
    );

    const refreshToken = tokens.refresh_token ?? existing?.refreshToken ?? null;
    if (!refreshToken) {
      throw new Error("Missing refresh token");
    }

    await upsertCalendarConnection({
      userId: user.id,
      provider: "google",
      providerAccountId: profile.id || profile.email || user.id,
      accountEmail: profile.email ?? null,
      accessToken: tokens.access_token!,
      refreshToken,
      tokenExpiresAt: new Date(Date.now() + (tokens.expires_in ?? 3600) * 1000),
      scope: tokens.scope ?? "https://www.googleapis.com/auth/calendar.events",
      connectedAt: new Date(),
      lastSyncedAt: null,
      revokedAt: null,
    });

    const url = new URL(returnTo, origin);
    url.searchParams.set("calendarLinked", "true");
    url.searchParams.set("eventId", eventId);
    return NextResponse.redirect(url);
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return jsonError(403, "FORBIDDEN", "Your account cannot connect a calendar.");
    }
    console.error("Google Calendar callback error:", error);
    const url = new URL(returnTo, origin);
    url.searchParams.set("calendarError", "callback_failed");
    if (eventId) url.searchParams.set("eventId", eventId);
    return NextResponse.redirect(url);
  }
}
