import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import EventDetails from "@/components/events/EventDetails";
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

  return <EventDetails event={event} />;
}

export default function EventPage({ params }: EventPageProps) {
  return (
    <Suspense fallback={<EventDetailLoading />}>
      <EventDetailLoader params={params} />
    </Suspense>
  );
}
