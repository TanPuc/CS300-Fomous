import { Suspense } from "react";
import EventCalendar from "@/components/calendar/EventCalendar";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { listActiveRegisteredEventIds } from "@/database/repositories/event-registrations";
import { findUserByEmail } from "@/database/repositories/users";
import { auth0 } from "@/lib/auth0";

export const instant = false;

export const metadata = { title: "Event calendar | Fomous" };

async function CalendarLoader() {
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
    <EventCalendar
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialRegisteredEventIds={initialRegisteredEventIds}
    />
  );
}

export default function CalendarPage() {
  return (
    <Suspense fallback={<main aria-busy="true">Loading calendar…</main>}>
      <CalendarLoader />
    </Suspense>
  );
}
