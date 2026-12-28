import { Suspense } from "react";
import FeedReviewWorkbench from "@/components/admin/FeedReviewWorkbench";
import styles from "@/components/admin/FeedReview.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import { requirePageRole } from "@/server/authorization";

export const instant = false;
export const metadata = { title: "Feed Review Workbench | Fomous" };

export default async function AdminFeedReviewDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const [{ role }, { id }] = await Promise.all([
    requirePageRole("platform_admin", "/admin"),
    params,
  ]);

  return (
    <div className={styles.workbenchPage}>
      <TopNavbar role={role} />
      <Suspense
        fallback={
          <main id="main-content" tabIndex={-1} className={styles.workbenchWrap}>
            <p role="status" className="py-10 text-center text-sm text-[#505965]">
              Loading review workbench…
            </p>
          </main>
        }
      >
        <FeedReviewWorkbench itemId={id} />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
