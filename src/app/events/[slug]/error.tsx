"use client";

import Link from "next/link";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import styles from "@/components/events/EventDetails.module.css";

export default function EventDetailError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className={styles.page}>
      <TopNavbar />
      <main className={styles.main}>
        <Link className={styles.backLink} href="/events">
          ‹ Back to feed
        </Link>
        <section className={styles.contentPanel} role="alert">
          <h1>Unable to load event</h1>
          <p className={styles.placeholderCopy}>
            There was a problem connecting to the events service. Please try
            again.
          </p>
          <div style={{ marginTop: 16, display: "flex", gap: 12 }}>
            <button
              className={styles.registerButton}
              style={{ width: "auto" }}
              type="button"
              onClick={reset}
            >
              Try again
            </button>
            <Link
              className={styles.calendarButton}
              style={{ width: "auto", marginTop: 0 }}
              href="/events"
            >
              Return to feed
            </Link>
          </div>
        </section>
      </main>
      <SiteFooter />
    </div>
  );
}
