import Link from "next/link";
import styles from "./SiteFooter.module.css";
import FomousWordmark from "./FomousWordmark";

export default function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <Link className={styles.brand} href="/events" aria-label="Fomous event feed">
          <FomousWordmark />
        </Link>
        <p>Campus Event Hub for HCMUS</p>
        <span className={styles.preview}>HCMUS Campus Events</span>
      </div>
    </footer>
  );
}
