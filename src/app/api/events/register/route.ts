import { NextRequest, NextResponse } from "next/server";
import { requireCurrentDbUser } from "@/lib/current-user";
import {
  createGoogleCalendarEvent,
  getValidGoogleAccessToken,
} from "@/lib/google-calendar";
import { findEventById, findEventBySlug } from "@/database/repositories/events";
import {
  cancelEventRegistration,
  upsertEventRegistration,
} from "@/database/repositories/event-registrations";
import {
  findCalendarConnectionCredentialsByUserAndProvider,
} from "@/database/repositories/calendar-connections";
import {
  createCalendarEventLink,
  findCalendarEventLink,
  updateCalendarEventLink,
} from "@/database/repositories/calendar-event-links";
import type { ReminderOption } from "@/types/registration";
import { jsonError } from "@/server/http";

type RegisterBody = {
  eventId?: string;
  syncCalendar?: boolean;
  reminder?: ReminderOption;
};

const UUID_RE =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isUuid(value: string) {
  return UUID_RE.test(value);
}

function getEventLocation(event: {
  locationName: string | null;
  locationAddress: string | null;
  meetingUrl: string | null;
}) {
  return (
    event.locationName ??
    event.locationAddress ??
    event.meetingUrl ??
    "TBA"
  );
}

export async function POST(req: NextRequest) {
  try {
    const user = await requireCurrentDbUser(req);
    const body = (await req.json()) as RegisterBody;
    const eventId = body.eventId;
    const syncCalendar = Boolean(body.syncCalendar);
    const reminder = body.reminder ?? "1_hour";

    if (!eventId) {
      return NextResponse.json({ error: "Missing eventId" }, { status: 400 });
    }

    const event = isUuid(eventId)
      ? await findEventById(eventId)
      : await findEventBySlug(eventId);
    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    if (event.endAt && event.endAt <= new Date()) {
      return NextResponse.json(
        {
          error: "This event has ended and cannot be added to your calendar.",
          code: "EVENT_ENDED",
        },
        { status: 409 },
      );
    }

    const resolvedEventId = event.id;
    await upsertEventRegistration(user.id, resolvedEventId);

    if (!syncCalendar) {
      return NextResponse.json({ registered: true, syncStatus: "SKIPPED" });
    }

    const { startAt, endAt } = event;
    if (!startAt || !endAt) {
      return NextResponse.json({
        registered: true,
        syncStatus: "FAILED",
        reason: "SCHEDULE_UNAVAILABLE",
      });
    }

    const connection = await findCalendarConnectionCredentialsByUserAndProvider(
      user.id,
      "google",
    );
    if (!connection) {
      return NextResponse.json({
        registered: true,
        syncStatus: "FAILED",
        reason: "NOT_LINKED",
      });
    }

    const existingLink = await findCalendarEventLink(connection.id, resolvedEventId);
    if (existingLink?.providerEventId && existingLink.syncStatus === "synced") {
      // Already synced; avoid duplicate Google events.
      return NextResponse.json({
        registered: true,
        syncStatus: "SYNCED",
        calendarEventUrl: `https://calendar.google.com/calendar/r/eventedit/${existingLink.providerEventId}`,
      });
    }

    try {
      const accessToken = await getValidGoogleAccessToken(connection);
      const gcalEvent = await createGoogleCalendarEvent({
        accessToken,
        title: event.title,
        location: getEventLocation(event),
        description: event.description ?? "Registered via Fomous",
        startIso: startAt.toISOString(),
        endIso: endAt.toISOString(),
        reminder,
      });

      if (existingLink) {
        await updateCalendarEventLink(existingLink.id, {
          providerCalendarId: "primary",
          providerEventId: gcalEvent.id,
          syncStatus: "synced",
          lastSyncedAt: new Date(),
          lastError: null,
        });
      } else {
        await createCalendarEventLink({
          connectionId: connection.id,
          eventId: resolvedEventId,
          providerCalendarId: "primary",
          providerEventId: gcalEvent.id,
          syncStatus: "synced",
          lastSyncedAt: new Date(),
          lastError: null,
        });
      }

      return NextResponse.json({
        registered: true,
        syncStatus: "SYNCED",
        calendarEventUrl: gcalEvent.htmlLink,
      });
    } catch (syncError) {
      const message =
        syncError instanceof Error ? syncError.message : "Sync failed";
      if (existingLink) {
        await updateCalendarEventLink(existingLink.id, {
          syncStatus: "failed",
          lastError: message.slice(0, 500),
        });
      } else {
        await createCalendarEventLink({
          connectionId: connection.id,
          eventId: resolvedEventId,
          providerCalendarId: "primary",
          syncStatus: "failed",
          lastError: message.slice(0, 500),
        });
      }
      console.error("Google Calendar sync failed:", syncError);
      return NextResponse.json({
        registered: true,
        syncStatus: "FAILED",
      });
    }
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return jsonError(403, "FORBIDDEN", "Your account cannot register for events.");
    }
    console.error("Event registration error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

export async function DELETE(req: NextRequest) {
  try {
    const user = await requireCurrentDbUser(req);
    const eventId = req.nextUrl.searchParams.get("eventId");
    if (!eventId) {
      return NextResponse.json({ error: "Missing eventId" }, { status: 400 });
    }

    const event = isUuid(eventId)
      ? await findEventById(eventId)
      : await findEventBySlug(eventId);
    if (!event) {
      return NextResponse.json({ error: "Event not found" }, { status: 404 });
    }

    await cancelEventRegistration(user.id, event.id);
    return NextResponse.json({ cancelled: true });
  } catch (error) {
    if (error instanceof Error && error.message === "UNAUTHENTICATED") {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    if (error instanceof Error && error.message === "FORBIDDEN") {
      return jsonError(403, "FORBIDDEN", "Your account cannot manage registrations.");
    }
    console.error("Cancel registration error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}
