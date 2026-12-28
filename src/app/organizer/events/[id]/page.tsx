import { forbidden, notFound } from "next/navigation";
import OrganizerEventManageView from "@/components/organizer/OrganizerEventManageView";
import styles from "@/components/organizer/Organizer.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import { requirePageRole } from "@/server/authorization";
import { EventNotFoundError } from "@/server/error";
import {
  EventManagementService,
  EventPermissionError,
} from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";

export const instant = false;
export const metadata = { title: "Manage Event | Fomous" };

export default async function ManageEventPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ view?: string; notice?: string }>;
}) {
  const { id } = await params;
  const sp = await searchParams;

  const { user, role } = await requirePageRole(
    "club_organizer",
    `/organizer/events/${id}`,
  );

  if (!isUuid(id)) {
    notFound();
  }

  let event;
  try {
    event = await EventManagementService.getManagedEventById(user, id);
  } catch (err) {
    if (err instanceof EventNotFoundError) {
      notFound();
    }
    if (err instanceof EventPermissionError) {
      forbidden();
    }
    throw err;
  }

  const [clubs, tags] = await Promise.all([
    EventManagementService.getManagedClubsForUser(user),
    EventManagementService.getActivePlatformTags(),
  ]);

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />
      <main id="main-content" tabIndex={-1} className={styles.main}>
        <OrganizerEventManageView
          initialEvent={event}
          clubs={clubs}
          tags={tags}
          isAdmin={user.role === "platform_admin"}
          initialView={sp.view === "edit" && event.publicationStatus !== "cancelled" ? "edit" : "manage"}
          initialNotice={sp.notice ?? null}
        />
      </main>
      <SiteFooter />
    </div>
  );
}
