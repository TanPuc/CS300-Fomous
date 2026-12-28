import PageNotice from "@/components/shared/PageNotice";

export default function Forbidden() {
  return (
    <PageNotice
      title="403 Forbidden"
      primary={{ href: "/events", label: "Back to events" }}
      showNavigation={false}
      alert
    >
      <p>Your account does not have access to this page.</p>
    </PageNotice>
  );
}
