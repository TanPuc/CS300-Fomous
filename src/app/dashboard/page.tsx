import { and, desc, eq, isNull } from "drizzle-orm";
import { requirePageRole } from "@/server/authorization";
import { db } from "@/server/db";
import { calendarConnections, calendarEventLinks, clubs, eventRegistrations, events } from "@/database/schema";
import { MyEventsView } from "@/components/events/MyEventsView";
import type { DrlSummary, MyEventItem } from "@/types/my-events";
import TopNavbar from "@/components/shared/TopNavbar";
import SiteFooter from "@/components/shared/SiteFooter";

export const instant = false;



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

export default async function DashboardPage() {
  const { user: dbUser, role } = await requirePageRole("student", "/dashboard");

  let registered: MyEventItem[] = [];
  let past: MyEventItem[] = [];

  if (dbUser) {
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
          eq(eventRegistrations.userId, dbUser.id),
          isNull(eventRegistrations.cancelledAt),
        ),
      )
      .orderBy(desc(events.startAt));

    // eslint-disable-next-line react-hooks/purity -- server-side timestamp for status/filtering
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
          timeDisplay: r.startAt && r.endAt ? formatTimeRange(r.startAt, r.endAt) : "Time TBA",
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

    registered = mapped.filter((m) => !m.isPast).map((m) => m.item);
    past = mapped.filter((m) => m.isPast).map((m) => m.item);
  }

  const drlSummary: DrlSummary = {
    eventsAttended: past.length,
    pointsEarned: 0,
    registeredDrlEvents: registered.length,
  };

  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa]">
      <TopNavbar role={role} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
        <MyEventsView
          initialRegistered={registered}
          initialPast={past}
          initialSaved={[]}
          drlSummary={drlSummary}
          searchQuery=""
        />
      </main>
      <SiteFooter />
    </div>
  );
}
