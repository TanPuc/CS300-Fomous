import EventCalendar from "@/components/calendar/EventCalendar";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { listActiveRegisteredEventIds } from "@/database/repositories/event-registrations";
import { getPublicViewer } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";

export const instant = false;

export const metadata = { title: "Event calendar | Fomous" };

export default async function CalendarPage() {
  const viewer = await getPublicViewer();
  enforceBrowserSession(viewer);
  const isAuthenticated = viewer.status === "active";
  let hasGoogleCalendarLinked = false;
  let initialRegisteredEventIds: string[] = [];

  if (viewer.status === "active") {
    try {
      const [connection, registeredIds] = await Promise.all([
        findCalendarConnectionByUserAndProvider(viewer.user.id, "google"),
        listActiveRegisteredEventIds(viewer.user.id),
      ]);
      hasGoogleCalendarLinked = Boolean(connection);
      initialRegisteredEventIds = registeredIds;
    } catch {
      // Public browsing remains available if account data can't be loaded.
    }
  }

  return (
    <EventCalendar
      role={viewer.role}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialRegisteredEventIds={initialRegisteredEventIds}
    />
  );
}
