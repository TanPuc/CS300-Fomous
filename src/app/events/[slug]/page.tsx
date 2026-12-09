import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EventDetails from "@/components/events/EventDetails";
import { demoEvents, getDemoEvent } from "@/lib/demo-events";
import { auth0 } from "@/lib/auth0";
import { findUserByEmail } from "@/database/repositories/users";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { findEventBySlug } from "@/database/repositories/events";
import { findEventRegistration } from "@/database/repositories/event-registrations";

type EventPageProps = {
  params: Promise<{ slug: string }>;
};

export function generateStaticParams() {
  return demoEvents.map((event) => ({ slug: event.slug }));
}

export async function generateMetadata({ params }: EventPageProps): Promise<Metadata> {
  const { slug } = await params;
  const event = getDemoEvent(slug);

  return {
    title: event ? event.title + " | Fomous" : "Event not found | Fomous",
    description: event
      ? event.title + " event details for the HCMUS campus."
      : "The requested event could not be found.",
  };
}

export default async function EventPage({ params }: EventPageProps) {
  const { slug } = await params;
  const event = getDemoEvent(slug);

  if (!event) notFound();

  const session = await auth0.getSession();
  const email = session?.user?.email;
  const isAuthenticated = Boolean(session);
  let hasGoogleCalendarLinked = false;
  let initialIsRegistered = false;

  if (email) {
    try {
      const dbUser = await findUserByEmail(email);
      if (dbUser) {
        const [connection, dbEvent] = await Promise.all([
          findCalendarConnectionByUserAndProvider(dbUser.id, "google"),
          findEventBySlug(slug),
        ]);
        hasGoogleCalendarLinked = Boolean(connection);

        if (dbEvent) {
          const registration = await findEventRegistration(dbUser.id, dbEvent.id);
          initialIsRegistered = Boolean(registration && !registration.cancelledAt);
        }
      }
    } catch {
      // Demo mode / DB unavailable: keep defaults.
    }
  }

  const relatedEvents = demoEvents
    .filter((item) => item.slug !== event.slug && item.category === event.category)
    .slice(0, 3);

  return (
    <EventDetails
      event={event}
      relatedEvents={relatedEvents}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialIsRegistered={initialIsRegistered}
    />
  );
}
