import type { Metadata } from "next";
import EventGrid from "@/components/events/EventGrid";

export const instant = false;

export const metadata: Metadata = {
  title: "Discover events | Fomous",
  description: "Every club event, seminar and workshop at HCMUS in one feed.",
};

type EventsPageProps = {
  searchParams: Promise<{ q?: string | string[] }>;
};

export default async function EventsPage({ searchParams }: EventsPageProps) {
  const { q } = await searchParams;
  const initialSearch = typeof q === "string" ? q : "";

  return <EventGrid initialSearch={initialSearch} />;
}
