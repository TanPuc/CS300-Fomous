import { and, desc, eq, isNull } from "drizzle-orm";
import {
  calendarConnections,
  calendarEventLinks,
  clubs,
  eventRegistrations,
  events,
} from "@/database/schema";
import { db } from "@/server/db";
import { listTagsByEventIds } from "@/database/repositories/tags";
import { formatEventDateFull, formatEventTimeRange } from "@/lib/events/format";
import type { MyEventItem } from "@/types/my-events";

function statusBadge(start: Date | null, end: Date | null, now: number) {
  if (end && end.getTime() < now) return "Past";
  if (!start || now < start.getTime()) return "Upcoming";
  return "Happening now";
}

export async function getMyEventsData(userId: string): Promise<{
  registered: MyEventItem[];
  past: MyEventItem[];
}> {
  const rows = await db
    .select({
      eventId: events.id,
      slug: events.slug,
      title: events.title,
      bannerUrl: events.bannerUrl,
      publicationStatus: events.publicationStatus,
      deletedAt: events.deletedAt,
      drlCategory: events.drlCategory,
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
  const tagsByEvent = await listTagsByEventIds(rows.map((row) => row.eventId));
  const seen = new Set<string>();
  const mapped: { isPast: boolean; item: MyEventItem }[] = [];

  for (const r of rows) {
    if (seen.has(r.eventId)) continue;
    seen.add(r.eventId);
    const phase = statusBadge(r.startAt, r.endAt, now);
    const available = !r.deletedAt && r.publicationStatus === "published";
    const status = r.deletedAt || r.publicationStatus === "draft"
      ? "Unavailable"
      : r.publicationStatus === "cancelled"
        ? "Cancelled"
        : phase;
    const tags = tagsByEvent.get(r.eventId) ?? [];
    mapped.push({
      isPast: phase === "Past",
      item: {
        id: r.eventId,
        slug: r.slug,
        title: r.title,
        dateDisplay: formatEventDateFull(r.startAt?.toISOString() ?? null),
        timeDisplay: formatEventTimeRange(
          r.startAt?.toISOString() ?? null,
          r.endAt?.toISOString() ?? null,
        ),
        location: r.locationName ?? r.locationAddress ?? r.meetingUrl ?? "TBA",
        statusBadge: status,
        categoryTag: tags.find((tag) => tag.slug !== "drl")?.name ?? "Event",
        isDrl: Boolean(r.drlCategory) || tags.some((tag) => tag.slug === "drl"),
        organizerName: r.clubName ?? "Organizer",
        bannerUrl: r.bannerUrl,
        canSync: available && phase !== "Past" && Boolean(r.startAt && r.endAt),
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

  return { registered, past };
}
