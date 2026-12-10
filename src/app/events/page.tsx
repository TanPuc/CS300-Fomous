import type { Metadata } from "next";
import { Suspense } from "react";
import EventGrid from "@/components/events/EventGrid";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { listActiveRegisteredEventIds } from "@/database/repositories/event-registrations";
import { findUserByEmail } from "@/database/repositories/users";
import { auth0 } from "@/lib/auth0";

export const instant = false;

export const metadata: Metadata = {
  title: "Discover events | Fomous",
  description: "Every club event, seminar and workshop at HCMUS in one feed.",
};

type EventsPageProps = {
  searchParams: Promise<{
    q?: string | string[];
    club?: string | string[];
    tag?: string | string[];
  }>;
};

async function EventsFeedLoader({ searchParams }: EventsPageProps) {
  const { q, club, tag } = await searchParams;
  const initialSearch = typeof q === "string" ? q : "";
  const initialClub = typeof club === "string" ? club : "all";
  const initialTag = typeof tag === "string" ? tag : "all";

  const session = await auth0.getSession();
  const email = session?.user?.email;
  const isAuthenticated = Boolean(session);
  let hasGoogleCalendarLinked = false;
  let initialRegisteredEventIds: string[] = [];

  if (email) {
    try {
      const dbUser = await findUserByEmail(email);
      if (dbUser) {
        const [connection, registeredEventIds] = await Promise.all([
          findCalendarConnectionByUserAndProvider(dbUser.id, "google"),
          listActiveRegisteredEventIds(dbUser.id),
        ]);
        hasGoogleCalendarLinked = Boolean(connection);
        initialRegisteredEventIds = registeredEventIds;
      }
    } catch {
      // DB unavailable: keep defaults.
    }
  }

  return (
    <EventGrid
      key={`${initialSearch}|${initialClub}|${initialTag}`}
      initialSearch={initialSearch}
      initialClub={initialClub}
      initialTag={initialTag}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialRegisteredEventIds={initialRegisteredEventIds}
    />
  );
}

export default function EventsPage({ searchParams }: EventsPageProps) {
  return (
    <Suspense fallback={<EventGrid key="fallback" />}>
      <EventsFeedLoader searchParams={searchParams} />
    </Suspense>
  );
}
