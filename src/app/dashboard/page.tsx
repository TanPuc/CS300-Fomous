import { redirect } from "next/navigation";
import { auth0 } from "@/lib/auth0";
import DashboardCard from "@/components/DashboardCard";

export const instant = false;

export default async function DashboardPage() {
  const session = await auth0.getSession();

  if (!session) {
    redirect("/auth/login");
  }

  return <DashboardCard name={session.user.name} email={session.user.email} />;
}
