import { Suspense } from "react";
import { notFound } from "next/navigation";
import OrganizerClubManageView from "@/components/organizer/OrganizerClubManageView";
import styles from "@/components/organizer/Organizer.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import { requirePageRole } from "@/server/authorization";
import {
  ClubManagementService,
  ClubNotFoundError,
  ClubPermissionError,
} from "@/server/clubs/clubManagementService";

export const instant = false;
export const metadata = { title: "Manage Club | Fomous" };

export default async function OrganizerClubDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const { user, role } = await requirePageRole(
    "club_organizer",
    `/organizer/clubs/${id}`,
  );

  let club;
  try {
    club = await ClubManagementService.getOrganizerClubDetail(user, id);
  } catch (error) {
    if (
      error instanceof ClubNotFoundError ||
      error instanceof ClubPermissionError
    ) {
      notFound();
    }
    throw error;
  }

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />
      <Suspense
        fallback={
          <main id="main-content" tabIndex={-1} className={styles.main}>
            <p role="status" className="text-sm text-[#505965]">
              Loading club workspace…
            </p>
          </main>
        }
      >
        <OrganizerClubManageView initialClub={club} />
      </Suspense>
      <SiteFooter />
    </div>
  );
}
