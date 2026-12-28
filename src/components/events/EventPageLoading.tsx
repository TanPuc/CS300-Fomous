import FomousWordmark from "@/components/shared/FomousWordmark";
import styles from "./EventPageLoading.module.css";

export default function EventPageLoading({ view }: { view: "feed" | "calendar" }) {
  const calendar = view === "calendar";

  return (
    <div className={styles.page}>
      <div className={styles.header} aria-hidden="true">
        <div className={styles.brand}>
          <FomousWordmark />
        </div>
      </div>
      <main id="main-content" tabIndex={-1} className={styles.main}>
        <p className={styles.status} role="status">
          {calendar ? "Loading calendar…" : "Loading events…"}
        </p>
        {calendar ? (
          <div className={styles.calendar} aria-hidden="true" />
        ) : (
          <div className={styles.feed} aria-hidden="true">
            <div />
            <div />
            <div />
          </div>
        )}
      </main>
    </div>
  );
}
