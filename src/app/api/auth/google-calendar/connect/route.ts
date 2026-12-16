import { NextRequest, NextResponse } from "next/server";
import { connection } from "next/server";
import { requireCurrentDbUser } from "@/lib/current-user";
import { jsonError } from "@/server/http";
import { getAppUrl } from "@/lib/google-calendar";
import {
  encodeGoogleOAuthState,
  sanitizeReturnTo,
} from "@/lib/google-oauth-state";

export async function GET(req: NextRequest) {
  await connection();
  try {
    const user = await requireCurrentDbUser(req);

    const eventId = req.nextUrl.searchParams.get("eventId");
    const returnTo = sanitizeReturnTo(req.nextUrl.searchParams.get("returnTo"));

    if (!eventId) {
      return NextResponse.json({ error: "Missing eventId" }, { status: 400 });
    }

    const clientId = process.env.GOOGLE_CLIENT_ID;
    if (!clientId) {
      return NextResponse.json(
        { error: "Missing GOOGLE_CLIENT_ID" },
        { status: 500 },
      );
    }

    const origin = getAppUrl(req.nextUrl.origin);
    const redirectUri = `${origin}/api/auth/google-calendar/callback`;

    const state = encodeGoogleOAuthState({
      eventId,
      returnTo,
      uid: user.id,
      ts: Date.now(),
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: "code",
      scope: [
        "openid",
        "email",
        "https://www.googleapis.com/auth/calendar.events",
      ].join(" "),
      access_type: "offline",
      prompt: "consent",
      include_granted_scopes: "true",
      state,
    });

    return NextResponse.redirect(
      `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    );
  } catch (error) {
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return jsonError(403, "FORBIDDEN", "Your account cannot connect a calendar.");
    }
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      const loginUrl = new URL("/auth/login", req.nextUrl.origin);
      loginUrl.searchParams.set("returnTo", req.nextUrl.pathname + req.nextUrl.search);
      return NextResponse.redirect(loginUrl);
    }
    console.error("Google Calendar connect error:", error);
    return NextResponse.json(
      { error: "Failed to start Google Calendar connection" },
      { status: 500 },
    );
  }
}
