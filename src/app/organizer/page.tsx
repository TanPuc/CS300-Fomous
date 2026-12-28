import { Suspense } from "react";
import OrganizerDashboard from "@/components/organizer/OrganizerDashboard";
import styles from "@/components/organizer/Organizer.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import { requirePageRole } from "@/server/authorization";

export const instant = false;
export const metadata = { title: "Organizer Dashboard | Fomous" };

export default async function OrganizerPage() {
  const { role } = await requirePageRole("club_organizer", "/organizer");

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />
      <Suspense
        fallback={
          <main id="main-content" tabIndex={-1} className={styles.main}>
            <p role="status" className="text-sm text-[#505965]">
              Loading organizer dashboard…
            </p>
          </main>
        }
      >
        <OrganizerDashboard />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
