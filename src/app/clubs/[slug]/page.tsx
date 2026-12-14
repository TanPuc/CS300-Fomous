import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import ClubProfileView from "@/components/clubs/ClubProfileView";
import {
  findCalendarConnectionByUserAndProvider,
  listFollowedTagIds,
} from "@/database";
import { listActiveRegisteredEventIds } from "@/database/repositories/event-registrations";
import { getPublicViewer } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";
import { getPublicClubProfile } from "@/server/subscriptions/subscriptionService";
import ClubProfileLoading from "./loading";

export const instant = false;

type ClubProfilePageProps = {
  params: Promise<{ slug: string }>;
};

export async function generateMetadata({
  params,
}: ClubProfilePageProps): Promise<Metadata> {
  const { slug } = await params;
  const profile = await getPublicClubProfile(slug).catch(() => null);

  return {
    title: profile
      ? `${profile.club.name} | Fomous`
      : "Club not found | Fomous",
    description: profile
      ? profile.club.description?.slice(0, 160) ||
        `Upcoming and past campus events hosted by ${profile.club.name}.`
      : "The requested club profile could not be found.",
  };
}

async function ClubProfileLoader({ params }: ClubProfilePageProps) {
  const { slug } = await params;

  const viewer = await getPublicViewer();
  enforceBrowserSession(viewer);
  const isAuthenticated = viewer.status === "active";
  const viewerUserId = isAuthenticated ? viewer.user.id : undefined;

  const profileData = await getPublicClubProfile(slug, viewerUserId);
  if (!profileData) {
    notFound();
  }

  let hasGoogleCalendarLinked = false;
  let registeredEventIds: string[] = [];
  let followedTagIds: string[] = [];

  if (viewer.status === "active") {
    try {
      const [connection, registeredIds, tagIds] = await Promise.all([
        findCalendarConnectionByUserAndProvider(viewer.user.id, "google"),
        listActiveRegisteredEventIds(viewer.user.id),
        listFollowedTagIds(viewer.user.id),
      ]);
      hasGoogleCalendarLinked = Boolean(connection);
      registeredEventIds = registeredIds;
      followedTagIds = tagIds;
    } catch {
      // Public club browsing remains available if account data cannot load.
    }
  }

  return (
    <ClubProfileView
      role={viewer.role}
      isAuthenticated={isAuthenticated}
      hasGoogleCalendarLinked={hasGoogleCalendarLinked}
      initialRegisteredEventIds={registeredEventIds}
      initialFollowedTagIds={followedTagIds}
      profile={profileData}
    />
  );
}

export default function ClubProfilePage({ params }: ClubProfilePageProps) {
  return (
    <Suspense fallback={<ClubProfileLoading />}>
      <ClubProfileLoader params={params} />
    </Suspense>
  );
}
