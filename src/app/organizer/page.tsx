import RoleDashboard from "@/components/shared/RoleDashboard";
import { requirePageRole } from "@/server/authorization";

export const instant = false;
export const metadata = { title: "Organizer Dashboard | Fomous" };

export default async function OrganizerPage() {
  const { role } = await requirePageRole("club_organizer", "/organizer");
  return <RoleDashboard role={role} title="Organizer Dashboard" />;
}
