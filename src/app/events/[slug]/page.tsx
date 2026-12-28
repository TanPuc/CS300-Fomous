import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventDetails from "@/components/events/EventDetails";
import { getPublicViewer } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { listActiveRegisteredEventIds } from "@/database/repositories/event-registrations";
import { findSubscription } from "@/database/repositories/subscriptions";
import { listFollowedTagIds } from "@/database/repositories/tag-subscriptions";
import { EventService } from "@/server/event/eventService";
import EventDetailLoading from "./loading";

export const instant = false;

type EventPageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: EventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = await EventService.getPublicEventByIdOrSlug(slug).catch(
    () => null,
  );

  return {
    title: event ? `${event.title} | Fomous` : "Event not found | Fomous",
    description: event
      ? event.description?.slice(0, 160) ||
        `${event.title} event details for the HCMUS campus.`
      : "The requested event could not be found.",
  };
}

async function EventDetailLoader({ params }: EventPageProps) {
  const { slug } = await params;
  const event = await EventService.getPublicEventByIdOrSlug(slug);

  if (!event) {
    notFound();
  }

  const viewer = await getPublicViewer();
  enforceBrowserSession(viewer);
  const isAuthenticated = viewer.status === "active";
  let hasGoogleCalendarLinked = false;
  let registeredEventIds: string[] = [];
  let followedTagIds: string[] = [];
  let initialIsSubscribedToClub = false;
  let conflictingRegisteredEvents: Array<{
    id: string;
    slug: string;
    title: string;
    startAt: string | null;
    endAt: string | null;
  }> = [];

  if (viewer.status === "active") {
    try {
      const [connection, registeredIds, tagIds, clubSub] = await Promise.all([
        findCalendarConnectionByUserAndProvider(viewer.user.id, "google"),
        listActiveRegisteredEventIds(viewer.user.id),
        listFollowedTagIds(viewer.user.id),
        event.club
          ? findSubscription(viewer.user.id, event.club.id)
          : Promise.resolve(null),
      ]);
      hasGoogleCalendarLinked = Boolean(connection);
      registeredEventIds = registeredIds;
      followedTagIds = tagIds;
      initialIsSubscribedToClub = Boolean(clubSub);

      if (event.startAt && event.endAt && registeredIds.length > 0) {
        const regSet = new Set(registeredIds);
        const overlapping = await EventService.findConflictingEvents({
          startAt: new Date(event.startAt),
          endAt: new Date(event.endAt),
          excludeEventId: event.id,
        });
        conflictingRegisteredEvents = overlapping
          .filter((item) => regSet.has(item.id))
          .map((item) => ({
            id: item.id,
            slug: item.slug,
            title: item.title,
            startAt: item.startAt,
            endAt: item.endAt,
          }));
      }
    } catch {
      // Public browsing remains available if account data can't be loaded.
    }
  }

  const initialIsRegistered = registeredEventIds.includes(event.id);

  return (
    <EventDetails
      event={event}
      role={viewer.role}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialIsRegistered={initialIsRegistered}
      registeredEventIds={registeredEventIds}
      initialFollowedTagIds={followedTagIds}
      initialIsSubscribedToClub={initialIsSubscribedToClub}
      conflictingRegisteredEvents={conflictingRegisteredEvents}
    />
  );
}

export default function EventPage({ params }: EventPageProps) {
  return (
    <Suspense fallback={<EventDetailLoading />}>
      <EventDetailLoader params={params} />
    </Suspense>
  );
}
