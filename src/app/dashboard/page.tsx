import { redirect } from "next/navigation";
import { requirePageRole } from "@/server/authorization";

export const instant = false;

export default async function DashboardPage() {
  await requirePageRole("student", "/dashboard");
  redirect("/profile?tab=my-events");
}
