import { and, desc, eq, isNull } from "drizzle-orm";
import {
  calendarConnections,
  calendarEventLinks,
  clubs,
  eventRegistrations,
  events,
} from "@/database/schema";
import { db } from "@/server/db";
import type { DrlSummary, MyEventItem } from "@/types/my-events";

function formatDateLabel(date: Date) {
  return new Intl.DateTimeFormat("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    timeZone: "Asia/Ho_Chi_Minh",
  }).format(date);
}

function formatTimeRange(start: Date, end: Date) {
  const fmt = new Intl.DateTimeFormat("en-GB", {
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Asia/Ho_Chi_Minh",
  });
  return `${fmt.format(start)}-${fmt.format(end)}`;
}

function statusBadge(start: Date | null, end: Date | null, now: number) {
  if (end && end.getTime() < now) return "Past";
  if (!start || now < start.getTime()) return "Upcoming";
  return "Happening";
}

export async function getMyEventsData(userId: string): Promise<{
  registered: MyEventItem[];
  past: MyEventItem[];
  saved: MyEventItem[];
  drlSummary: DrlSummary;
}> {
  const rows = await db
    .select({
      eventId: events.id,
      slug: events.slug,
      title: events.title,
      startAt: events.startAt,
      endAt: events.endAt,
      locationName: events.locationName,
      locationAddress: events.locationAddress,
      meetingUrl: events.meetingUrl,
      clubName: clubs.name,
      linkSyncStatus: calendarEventLinks.syncStatus,
    })
    .from(eventRegistrations)
    .innerJoin(events, eq(eventRegistrations.eventId, events.id))
    .leftJoin(clubs, eq(events.clubId, clubs.id))
    .leftJoin(
      calendarConnections,
      and(
        eq(calendarConnections.userId, eventRegistrations.userId),
        eq(calendarConnections.provider, "google"),
      ),
    )
    .leftJoin(
      calendarEventLinks,
      and(
        eq(calendarEventLinks.connectionId, calendarConnections.id),
        eq(calendarEventLinks.eventId, events.id),
      ),
    )
    .where(
      and(
        eq(eventRegistrations.userId, userId),
        isNull(eventRegistrations.cancelledAt),
      ),
    )
    .orderBy(desc(events.startAt));

  const now = Date.now();
  const seen = new Set<string>();
  const mapped: { isPast: boolean; item: MyEventItem }[] = [];

  for (const r of rows) {
    if (seen.has(r.eventId)) continue;
    seen.add(r.eventId);
    const status = statusBadge(r.startAt, r.endAt, now);
    mapped.push({
      isPast: status === "Past",
      item: {
        id: r.eventId,
        slug: r.slug,
        title: r.title,
        dateDisplay: r.startAt ? formatDateLabel(r.startAt) : "Date TBA",
        timeDisplay:
          r.startAt && r.endAt
            ? formatTimeRange(r.startAt, r.endAt)
            : "Time TBA",
        location: r.locationName ?? r.locationAddress ?? r.meetingUrl ?? "TBA",
        statusBadge: status,
        categoryTag: "Event",
        isDrl: false,
        organizerName: r.clubName ?? "Organizer",
        bannerUrl: null,
        syncState:
          r.linkSyncStatus === "synced"
            ? "SYNCED"
            : r.linkSyncStatus === "failed"
              ? "FAILED"
              : "NOT_SYNCED",
      },
    });
  }

  const registered = mapped.filter((m) => !m.isPast).map((m) => m.item);
  const past = mapped.filter((m) => m.isPast).map((m) => m.item);

  return {
    registered,
    past,
    saved: [],
    drlSummary: {
      eventsAttended: past.length,
      pointsEarned: 0,
      registeredDrlEvents: registered.length,
    },
  };
}
