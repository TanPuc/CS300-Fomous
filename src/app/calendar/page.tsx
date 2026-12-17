import { redirect } from "next/navigation";

export const instant = false;

export const metadata = { title: "Event calendar | Fomous" };

type CalendarPageProps = {
  searchParams: Promise<{
    view?: string | string[];
    date?: string | string[];
    q?: string | string[];
    tag?: string | string[];
    eventId?: string | string[];
    calendarLinked?: string | string[];
    calendarError?: string | string[];
  }>;
};

export default async function CalendarPage({
  searchParams,
}: CalendarPageProps) {
  const sp = await searchParams;
  const next = new URLSearchParams();
  next.set("view", "calendar");

  if (sp.view === "week" || sp.view === "day" || sp.view === "month") {
    next.set("scale", sp.view);
  }
  if (typeof sp.date === "string" && sp.date) next.set("date", sp.date);
  if (typeof sp.q === "string" && sp.q) next.set("q", sp.q);
  if (typeof sp.eventId === "string" && sp.eventId) {
    next.set("eventId", sp.eventId);
  }
  if (typeof sp.calendarLinked === "string" && sp.calendarLinked) {
    next.set("calendarLinked", sp.calendarLinked);
  }
  if (typeof sp.calendarError === "string" && sp.calendarError) {
    next.set("calendarError", sp.calendarError);
  }
  const tags = Array.isArray(sp.tag)
    ? sp.tag
    : typeof sp.tag === "string"
      ? [sp.tag]
      : [];
  for (const tag of tags) {
    if (tag) next.append("tag", tag);
  }

  redirect(`/events?${next.toString()}`);
}
