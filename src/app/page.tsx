import AuthScreen from "@/components/AuthScreen";
import { getAuthContext } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";
import { redirect } from "next/navigation";

export const instant = false;
export const metadata = { title: "Sign in | Fomous" };

export default async function Home() {
  const context = await getAuthContext();
  enforceBrowserSession(context);

  if (context.status === "active") redirect("/events");

  return <AuthScreen />;
}
