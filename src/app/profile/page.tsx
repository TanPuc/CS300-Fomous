import { Suspense } from "react";
import { redirect } from "next/navigation";
import { listCalendarConnections } from "@/database";
import { loadCurrentProfile } from "@/server/profile";
import TopNavbar from "@/components/shared/TopNavbar";
import ProfileForm from "@/components/profile/ProfileForm";
import styles from "@/components/profile/Profile.module.css";

export const metadata = { title: "Profile & account settings | Fomous" };
export const instant = false;

const roleLabels = {
  student: "Student",
  club_organizer: "Club Organizer",
  platform_admin: "Platform Administrator",
};

async function ProfileContent() {
  const current = await loadCurrentProfile();
  if (current.status === "signed-out")
    redirect("/auth/login?returnTo=%2Fprofile");
  if (current.status === "denied")
    return (
      <section className={styles.card}>
        <p role="alert">{current.message}</p>
        <a className={styles.button} href="/auth/logout">
          Sign out
        </a>
      </section>
    );

  const { profile, email, picture } = current;
  const {
    items: [connection],
  } = await listCalendarConnections({
    userId: profile.id,
    provider: "google",
    limit: 1,
  });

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
          <p id="subscriptions-placeholder" className={styles.secondary}>
            Subscription settings are coming soon.
          </p>
        </div>
        <button
          type="button"
          className={styles.button}
          disabled
          aria-describedby="subscriptions-placeholder"
        >
          Manage
        </button>
      </section>
      <section
        className={`${styles.card} ${styles.cardRow}`}
        aria-labelledby="session-card"
      >
        <div>
          <h2 id="session-card">Session</h2>
          <p className={styles.secondary}>
            Signed in as {roleLabels[profile.role]}
          </p>
        </div>
        <a className={styles.button} href="/auth/logout">
          Sign out
        </a>
      </section>
    </>
  );
}

export default function ProfilePage() {
  return (
    <div className={styles.page}>
      <TopNavbar profile />
      <main className={styles.main}>
        <h1>Profile &amp; account settings</h1>
        <Suspense fallback={<p role="status">Loading your profile…</p>}>
          <ProfileContent />
        </Suspense>
      </main>
      <footer className={styles.footer} />
    </div>
  );
}
