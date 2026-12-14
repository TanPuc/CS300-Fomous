import Link from "next/link";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import styles from "@/components/clubs/ClubProfile.module.css";

export default function ClubNotFound() {
  return (
    <div className={styles.page}>
      <TopNavbar />
      <main className={styles.main}>
        <Link className={styles.backLink} href="/subscriptions">
          ← Back to subscriptions
        </Link>
        <section className={styles.emptyPanel}>
          <h1>Club not found</h1>
          <p>
            This club profile is unavailable, unverified, or may have been
            removed.
          </p>
          <div className={styles.emptyActions}>
            <Link className={styles.followButton} href="/subscriptions">
              Browse club directory
            </Link>
            <Link className={styles.pillLink} href="/events">
              Browse all events
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
