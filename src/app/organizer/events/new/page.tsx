import EventFormWorkspace from "@/components/organizer/EventFormWorkspace";
import styles from "@/components/organizer/Organizer.module.css";
import SiteFooter from "@/components/shared/SiteFooter";
import TopNavbar from "@/components/shared/TopNavbar";
import { requirePageRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";

export const instant = false;
export const metadata = { title: "Create Event | Fomous" };

export default async function CreateEventPage() {
  const { user, role } = await requirePageRole(
    "club_organizer",
    "/organizer/events/new",
  );

  const [clubs, tags] = await Promise.all([
    EventManagementService.getManagedClubsForUser(user),
    EventManagementService.getActivePlatformTags(),
  ]);

  return (
    <div className={styles.page}>
      <TopNavbar role={role} />
      <main id="main-content" tabIndex={-1} className={styles.main}>
        <EventFormWorkspace
          mode="create"
          clubs={clubs}
          tags={tags}
          isAdmin={user.role === "platform_admin"}
          backHref="/organizer"
        />
      </main>
      <SiteFooter />
    </div>
  );
}
