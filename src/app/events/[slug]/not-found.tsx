import PageNotice from "@/components/shared/PageNotice";

export default function EventNotFound() {
  return (
    <PageNotice
      title="Event not found"
      primary={{ href: "/events", label: "Browse all events" }}
    >
      <p>This event may have been removed or is not yet published.</p>
    </PageNotice>
  );
}
