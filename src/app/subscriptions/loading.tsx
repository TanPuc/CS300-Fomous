import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import styles from "@/components/subscriptions/Subscriptions.module.css";

export default function SubscriptionsLoading() {
  return (
    <div className={styles.page}>
      <TopNavbar />
      <main id="main-content" tabIndex={-1}
        className={styles.main}
        aria-busy="true"
        aria-label="Loading subscriptions"
      >
        <div className={styles.headerBlock}>
          <div className={styles.skeletonHeading} />
          <div className={styles.skeletonSubheading} />
        </div>
        <div className={styles.layout}>
          <div className={styles.primaryColumn}>
            <div className={styles.sectionCard}>
              <div className={styles.skeletonRow} />
              <div className={styles.skeletonRow} />
              <div className={styles.skeletonRow} />
            </div>
          </div>
          <aside className={styles.sidebarColumn}>
            <div className={styles.sectionCard}>
              <div className={styles.skeletonRow} />
              <div className={styles.skeletonRow} />
            </div>
          </aside>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
