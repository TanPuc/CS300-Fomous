import type { Metadata } from "next";
import { Suspense } from "react";
import EventGrid from "@/components/events/EventGrid";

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

  return (
    <EventGrid
      key={`${initialSearch}|${initialClub}|${initialTag}`}
      initialSearch={initialSearch}
      initialClub={initialClub}
      initialTag={initialTag}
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
