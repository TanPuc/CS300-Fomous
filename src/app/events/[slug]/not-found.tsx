import Link from "next/link";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import styles from "@/components/events/EventDetails.module.css";

export default function EventNotFound() {
  return (
    <div className={styles.page}>
      <TopNavbar />
      <main className={styles.main}>
        <Link className={styles.backLink} href="/events">
          ‹ Back to feed
        </Link>
        <section className={styles.contentPanel}>
          <h1>Event not found</h1>
          <p className={styles.placeholderCopy}>
            This event may have been removed or is not yet published.
          </p>
          <div style={{ marginTop: 16 }}>
            <Link
              className={styles.registerButton}
              style={{ width: "auto" }}
              href="/events"
            >
              Browse all events
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
