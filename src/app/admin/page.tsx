import { Suspense } from "react";
import AdminDashboard from "@/components/admin/AdminDashboard";
import styles from "@/components/admin/AdminDashboard.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import { requirePageRole } from "@/server/authorization";

export const instant = false;
export const metadata = { title: "Admin Dashboard | Fomous" };

export default async function AdminPage() {
  const { user, role } = await requirePageRole("platform_admin", "/admin");

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />
      <Suspense
        fallback={
          <main id="main-content" tabIndex={-1} className={styles.main}>
            <p role="status" className="text-sm text-[#505965]">
              Loading admin dashboard…
            </p>
          </main>
        }
      >
        <AdminDashboard currentUserId={user.id} />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
