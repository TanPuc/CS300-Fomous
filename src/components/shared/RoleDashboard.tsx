import type { UserRole } from "@/database/schema";
import { ROLE_LABELS } from "@/lib/rbac";
import SiteFooter from "./SiteFooter";
import TopNavbar from "./TopNavbar";

export default function RoleDashboard({
  role,
  title,
}: {
  role: UserRole;
  title: string;
}) {
  return (
    <div className="flex min-h-screen flex-col bg-[#fafafa] text-[#1f2328]">
      <TopNavbar role={role} />
      <main className="mx-auto w-full max-w-6xl flex-1 px-6 py-10">
        <h1 className="text-3xl font-bold">{title}</h1>
        <p className="mt-3">Signed in as {ROLE_LABELS[role]}.</p>
        <p className="mt-2 text-[#4a515a]">
          Dashboard features are coming soon.
        </p>
      </main>
      <SiteFooter />
    </div>
  );
}
