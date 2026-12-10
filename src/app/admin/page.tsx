import RoleDashboard from "@/components/shared/RoleDashboard";
import { requirePageRole } from "@/server/authorization";

export const instant = false;
export const metadata = { title: "Admin Dashboard | Fomous" };

export default async function AdminPage() {
  const { role } = await requirePageRole("platform_admin", "/admin");
  return <RoleDashboard role={role} title="Admin Dashboard" />;
}
