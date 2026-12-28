import PageNotice from "@/components/shared/PageNotice";

export const metadata = {
  title: "Account suspended | Fomous",
  description: "Your Fomous account is currently suspended.",
};

export default function AccountSuspendedPage() {
  return (
    <PageNotice
      title="Your account has been suspended"
      primary={{ href: "/events", label: "Browse public events" }}
      secondary={{ href: "/", label: "Back to sign in" }}
      alert
    >
      <p>An administrator has suspended access for this account, and your active session has been signed out. Public campus event listings remain available without signing in.</p>
      <p>If you believe this was a mistake or your access has been restored, contact a platform administrator or try signing in again later.</p>
    </PageNotice>
  );
}
