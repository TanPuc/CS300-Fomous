import { Suspense } from "react";
import EventCalendar from "@/components/calendar/EventCalendar";

export const metadata = { title: "Event calendar | Fomous" };
export default function CalendarPage() {
  return (
    <Suspense fallback={<main aria-busy="true">Loading calendar…</main>}>
      <EventCalendar />
    </Suspense>
  );
}
