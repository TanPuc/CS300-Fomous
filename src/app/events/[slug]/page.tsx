import type { Metadata } from "next";
import { notFound } from "next/navigation";
import EventDetails from "@/components/events/EventDetails";
import { demoEvents, getDemoEvent } from "@/lib/demo-events";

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

  const relatedEvents = demoEvents
    .filter((item) => item.slug !== event.slug && item.category === event.category)
    .slice(0, 3);

  return <EventDetails event={event} relatedEvents={relatedEvents} />;
}
