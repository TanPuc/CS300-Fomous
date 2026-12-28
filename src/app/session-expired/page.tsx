import PageNotice from "@/components/shared/PageNotice";

export const metadata = {
  title: "Session expired | Fomous",
  description: "Your Fomous session was invalidated after an account status update.",
};

export default function SessionExpiredPage() {
  return (
    <PageNotice
      title="Your session is no longer valid"
      primary={{ href: "/", label: "Sign in again" }}
      secondary={{ href: "/events", label: "Browse public events" }}
      alert
    >
      <p>Your account access status was updated since this session was created, so you have been signed out for security. Please sign in again to continue using authenticated features.</p>
    </PageNotice>
  );
}
