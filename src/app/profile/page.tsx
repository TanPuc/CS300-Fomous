import Link from "next/link";
import { Suspense } from "react";
import { listCalendarConnections } from "@/database";
import { requirePageRole } from "@/server/authorization";
import { getMyEventsData } from "@/server/event/myEventsService";
import { getUserSubscriptionSummary } from "@/server/subscriptions/subscriptionService";
import { ROLE_LABELS } from "@/lib/rbac";
import { getSignInPicture } from "@/lib/profile";
import { MyEventsView } from "@/components/events/MyEventsView";
import ProfileForm from "@/components/profile/ProfileForm";
import ProfileTabs from "@/components/profile/ProfileTabs";
import styles from "@/components/profile/Profile.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";

export const metadata = { title: "Profile & account settings | Fomous" };
export const instant = false;

type ProfilePageProps = {
  searchParams: Promise<{ tab?: string | string[] }>;
};

async function ProfileContent({
  user: profile,
  identity,
  role,
  initialTab,
}: Awaited<ReturnType<typeof requirePageRole>> & {
  initialTab: "settings" | "my-events";
}) {
  const email = identity.email || profile.email;
  const picture = getSignInPicture(identity.picture);
  const [
    {
      items: [connection],
    },
    subscriptionSummary,
    myEventsData,
  ] = await Promise.all([
    listCalendarConnections({
      userId: profile.id,
      provider: "google",
      limit: 1,
    }),
    getUserSubscriptionSummary(profile.id),
    getMyEventsData(profile.id),
  ]);

  const settingsPanel = (
    <>
      <ProfileForm
        email={email}
        picture={picture}
        hasAvatar={profile.hasAvatar}
        fields={{
          fullName: profile.fullName,
          studentId: profile.studentId ?? "",
          faculty: profile.faculty ?? "",
        }}
      />
      <section className={styles.card} aria-labelledby="google-card">
        <h2 id="google-card">Linked Google account</h2>
        <div className={styles.cardRow}>
          <div className={styles.googleAccount}>
            <span className={styles.googleIcon} aria-hidden="true">
              G
            </span>
            <div>
              <strong>
                {connection
                  ? connection.accountEmail || "Google account"
                  : "No Google account linked"}
              </strong>
            </div>
            {connection && <span className={styles.badge}>Connected</span>}
          </div>
          <button type="button" className={styles.button} disabled>
            {connection ? "Disconnect" : "Connect"}
          </button>
        </div>
      </section>
      <section
        className={`${styles.card} ${styles.cardRow}`}
        aria-labelledby="subscriptions-card"
      >
        <div>
          <h2 id="subscriptions-card">Subscriptions &amp; Notifications</h2>
          <p className={styles.secondary}>
            Following {subscriptionSummary.clubCount}{" "}
            {subscriptionSummary.clubCount === 1 ? "club" : "clubs"} and{" "}
            {subscriptionSummary.tagCount}{" "}
            {subscriptionSummary.tagCount === 1 ? "event tag" : "event tags"}.
          </p>
        </div>
        <Link
          className={`${styles.button} ${styles.primary}`}
          href="/subscriptions"
        >
          Manage
        </Link>
      </section>
      <section
        className={`${styles.card} ${styles.cardRow}`}
        aria-labelledby="session-card"
      >
        <div>
          <h2 id="session-card">Session</h2>
          <p className={styles.secondary}>Signed in as {ROLE_LABELS[role]}</p>
        </div>
        <a
          className={`${styles.button} ${styles.danger}`}
          href="/auth/logout"
        >
          Sign out
        </a>
      </section>
    </>
  );

  const myEventsPanel = (
    <MyEventsView
      initialRegistered={myEventsData.registered}
      initialPast={myEventsData.past}
      hasGoogleCalendarLinked={Boolean(connection && !connection.revokedAt)}
    />
  );

  return (
    <ProfileTabs
      initialTab={initialTab}
      settingsPanel={settingsPanel}
      myEventsPanel={myEventsPanel}
    />
  );
}

export default async function ProfilePage({ searchParams }: ProfilePageProps) {
  const [{ tab }, context] = await Promise.all([
    searchParams,
    requirePageRole("student", "/profile"),
  ]);
  const initialTab = tab === "my-events" ? "my-events" : "settings";

  return (
    <div className={styles.page}>
      <TopNavbar profile role={context.role} />
      <main id="main-content" tabIndex={-1} className={styles.main}>
        <h1>Profile &amp; account settings</h1>
        <Suspense fallback={<p role="status">Loading your profile…</p>}>
          <ProfileContent {...context} initialTab={initialTab} />
        </Suspense>
      </main>
      <SiteFooter />
    </div>
  );
}
