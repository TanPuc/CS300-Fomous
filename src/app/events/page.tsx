import type { Metadata } from "next";
import EventGrid from "@/components/events/EventGrid";
import { findCalendarConnectionByUserAndProvider } from "@/database/repositories/calendar-connections";
import { listActiveRegisteredEventIds } from "@/database/repositories/event-registrations";
import { listFollowedTagIds } from "@/database/repositories/tag-subscriptions";
import { getPublicViewer } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";

export const instant = false;

export const metadata: Metadata = {
  title: "Discover events | Fomous",
  description: "Every club event, seminar and workshop at HCMUS in one feed.",
};

type EventsPageProps = {
  searchParams: Promise<{
    view?: string | string[];
    q?: string | string[];
    club?: string | string[];
    tag?: string | string[];
  }>;
};

export default async function EventsPage({ searchParams }: EventsPageProps) {
  const { view, q, club, tag } = await searchParams;
  const initialView = view === "calendar" ? "calendar" : "grid";
  const initialSearch = typeof q === "string" ? q : "";
  const initialClub = typeof club === "string" ? club : "all";
  const initialTag = typeof tag === "string" ? tag : "all";

  const viewer = await getPublicViewer();
  enforceBrowserSession(viewer);
  const isAuthenticated = viewer.status === "active";
  let hasGoogleCalendarLinked = false;
  let initialRegisteredEventIds: string[] = [];
  let initialFollowedTagIds: string[] = [];

  if (viewer.status === "active") {
    const [connection, registeredIds, followedTagIds] = await Promise.all([
      findCalendarConnectionByUserAndProvider(viewer.user.id, "google").catch(
        () => null,
      ),
      listActiveRegisteredEventIds(viewer.user.id).catch(() => []),
      listFollowedTagIds(viewer.user.id).catch(() => []),
    ]);
    hasGoogleCalendarLinked = Boolean(connection);
    initialRegisteredEventIds = registeredIds;
    initialFollowedTagIds = followedTagIds;
  }

  return (
    <EventGrid
      key={`${initialSearch}|${initialClub}|${initialTag}`}
      initialView={initialView}
      initialSearch={initialSearch}
      initialClub={initialClub}
      initialTag={initialTag}
      role={viewer.role}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialRegisteredEventIds={initialRegisteredEventIds}
      initialFollowedTagIds={initialFollowedTagIds}
    />
  );
}
