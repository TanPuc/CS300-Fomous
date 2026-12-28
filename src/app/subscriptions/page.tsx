import type { Metadata } from "next";
import { Suspense } from "react";
import SubscriptionsView from "@/components/subscriptions/SubscriptionsView";
import { getPublicViewer } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";
import {
  listClubDirectory,
  listTagDirectory,
} from "@/server/subscriptions/subscriptionService";
import { getUserDigestPreferences } from "@/server/notifications/digestService";
import SubscriptionsLoading from "./loading";

export const instant = false;

export const metadata: Metadata = {
  title: "Subscriptions & notifications | Fomous",
  description:
    "Follow HCMUS campus clubs and event tags to receive event updates and email alerts.",
};

type SubscriptionsPageProps = {
  searchParams: Promise<{
    tab?: string | string[];
    q?: string | string[];
    category?: string | string[];
    filter?: string | string[];
  }>;
};

async function SubscriptionsLoader({ searchParams }: SubscriptionsPageProps) {
  const params = await searchParams;
  const initialTab = params.tab === "tags" ? "tags" : "clubs";
  const initialSearch = typeof params.q === "string" ? params.q : "";
  const initialCategory =
    typeof params.category === "string" ? params.category : "all";
  const initialFilter =
    params.filter === "subscribed" ? "subscribed" : "all";

  const viewer = await getPublicViewer();
  enforceBrowserSession(viewer);
  const isAuthenticated = viewer.status === "active";
  const viewerUserId = isAuthenticated ? viewer.user.id : undefined;

  const [clubDirectory, tagDirectory, digestPreferences] = await Promise.all([
    listClubDirectory({ viewerUserId, limit: 100 }),
    listTagDirectory({ viewerUserId }),
    viewerUserId
      ? getUserDigestPreferences(viewerUserId)
      : Promise.resolve({
          frequency: "daily" as const,
          drlOnly: false,
        }),
  ]);

  return (
    <SubscriptionsView
      role={viewer.role}
      isAuthenticated={isAuthenticated}
      initialClubs={clubDirectory.data}
      initialCategories={clubDirectory.meta.categories}
      initialTags={tagDirectory}
      initialTab={initialTab}
      initialSearch={initialSearch}
      initialCategory={initialCategory}
      initialFilter={initialFilter}
      initialDigestPreferences={digestPreferences}
    />
  );
}

export default function SubscriptionsPage({
  searchParams,
}: SubscriptionsPageProps) {
  return (
    <Suspense fallback={<SubscriptionsLoading />}>
      <SubscriptionsLoader searchParams={searchParams} />
    </Suspense>
  );
}
