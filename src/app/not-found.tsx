import PageNotice from "@/components/shared/PageNotice";

export default function NotFound() {
  return (
    <PageNotice
      title="Page not found"
      primary={{ href: "/events", label: "Browse all events" }}
      showNavigation={false}
    >
      <p>Check the address or return to the campus event feed.</p>
    </PageNotice>
  );
}
