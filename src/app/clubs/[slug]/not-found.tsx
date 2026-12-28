import PageNotice from "@/components/shared/PageNotice";

export default function ClubNotFound() {
  return (
    <PageNotice
      title="Club not found"
      primary={{ href: "/subscriptions", label: "Browse club directory" }}
      secondary={{ href: "/events", label: "Browse all events" }}
    >
      <p>This club profile is unavailable, unverified, or may have been removed.</p>
    </PageNotice>
  );
}
