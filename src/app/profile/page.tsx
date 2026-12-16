import Link from "next/link";
import { Suspense } from "react";
import { listCalendarConnections } from "@/database";
import { requirePageRole } from "@/server/authorization";
import { getUserSubscriptionSummary } from "@/server/subscriptions/subscriptionService";
import { ROLE_LABELS } from "@/lib/rbac";
import { getSignInPicture } from "@/lib/profile";
import TopNavbar from "@/components/shared/TopNavbar";
import ProfileForm from "@/components/profile/ProfileForm";
import styles from "@/components/profile/Profile.module.css";

export const metadata = { title: "Profile & account settings | Fomous" };
export const instant = false;

async function ProfileContent({
  user: profile,
  identity,
  role,
}: Awaited<ReturnType<typeof requirePageRole>>) {
  const email = identity.email || profile.email;
  const picture = getSignInPicture(identity.picture);
  const [
    {
      items: [connection],
    },
    subscriptionSummary,
  ] = await Promise.all([
    listCalendarConnections({
      userId: profile.id,
      provider: "google",
      limit: 1,
    }),
    getUserSubscriptionSummary(profile.id),
  ]);

  return (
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
              <p id="calendar-placeholder" className={styles.secondary}>
                Google Calendar controls will be available after integration.
              </p>
            </div>
            {connection && <span className={styles.badge}>Connected</span>}
          </div>
          <button
            type="button"
            className={styles.button}
            disabled
            aria-describedby="calendar-placeholder"
          >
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
            Subscribed to {subscriptionSummary.clubCount}{" "}
            {subscriptionSummary.clubCount === 1 ? "club" : "clubs"} and
            following {subscriptionSummary.tagCount}{" "}
            {subscriptionSummary.tagCount === 1 ? "event tag" : "event tags"}.
          </p>
        </div>
        <Link className={styles.button} href="/subscriptions">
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
        <a className={styles.button} href="/auth/logout">
          Sign out
        </a>
      </section>
    </>
  );
}

export default async function ProfilePage() {
  const context = await requirePageRole("student", "/profile");
  return (
    <div className={styles.page}>
      <TopNavbar profile role={context.role} />
      <main className={styles.main}>
        <h1>Profile &amp; account settings</h1>
        <Suspense fallback={<p role="status">Loading your profile…</p>}>
          <ProfileContent {...context} />
        </Suspense>
      </main>
      <footer className={styles.footer} />
    </div>
  );
}
