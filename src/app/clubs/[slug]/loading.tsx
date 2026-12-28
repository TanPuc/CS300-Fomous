import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import styles from "@/components/clubs/ClubProfile.module.css";

export default function ClubProfileLoading() {
  return (
    <div className={styles.page}>
      <TopNavbar />
      <main id="main-content" tabIndex={-1}
        className={styles.main}
        aria-busy="true"
        aria-label="Loading club profile"
      >
        <div className={styles.skeletonBack} />
        <div className={styles.heroCard}>
          <div className={styles.banner}>
            <span>Loading club profile...</span>
          </div>
          <div className={styles.heroBody}>
            <div className={styles.logoWrap}>
              <div className={styles.logoCircle} />
            </div>
            <div className={styles.heroInfo}>
              <div className={styles.skeletonTitle} />
              <div className={styles.skeletonLine} />
            </div>
          </div>
        </div>
      </main>
      <SiteFooter />
    </div>
  );
}
