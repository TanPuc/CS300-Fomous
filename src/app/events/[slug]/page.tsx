import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventDetails from "@/components/events/EventDetails";
import { auth0 } from "@/lib/auth0";
import { findUserByEmail } from "@/database/repositories/users";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { findEventRegistration } from "@/database/repositories/event-registrations";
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

  const session = await auth0.getSession();
  const email = session?.user?.email;
  const isAuthenticated = Boolean(session);
  let hasGoogleCalendarLinked = false;
  let initialIsRegistered = false;

  if (email) {
    try {
      const dbUser = await findUserByEmail(email);
      if (dbUser) {
        const [connection, registration] = await Promise.all([
          findCalendarConnectionByUserAndProvider(dbUser.id, "google"),
          findEventRegistration(dbUser.id, event.id),
        ]);
        hasGoogleCalendarLinked = Boolean(connection);
        initialIsRegistered = Boolean(registration && !registration.cancelledAt);
      }
    } catch {
      // DB unavailable: keep defaults.
    }
  }

  return (
    <EventDetails
      event={event}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialIsRegistered={initialIsRegistered}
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
