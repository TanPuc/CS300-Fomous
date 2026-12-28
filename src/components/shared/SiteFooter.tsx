import Link from "next/link";
import styles from "./SiteFooter.module.css";
import FomousWordmark from "./FomousWordmark";

export default function SiteFooter() {
  return (
    <footer className={styles.footer}>
      <div className={styles.inner}>
        <Link className={styles.brand} href="/events" aria-label="Fomous event feed">
          <FomousWordmark size={24} />
        </Link>
        <p>Campus Event Hub for HCMUS</p>
      </div>
    </footer>
  );
}
