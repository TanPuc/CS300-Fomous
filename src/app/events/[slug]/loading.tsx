import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import styles from "@/components/events/EventDetails.module.css";

export default function EventDetailLoading() {
  return (
    <div className={styles.page}>
      <TopNavbar />
      <main id="main-content" tabIndex={-1} className={styles.main} aria-busy="true" aria-label="Loading event details">
        <div
          style={{
            height: 20,
            width: 120,
            borderRadius: 6,
            background: "#eceef1",
            marginBottom: 16,
          }}
        />
        <div className={styles.banner}>
          <span>Loading event...</span>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
