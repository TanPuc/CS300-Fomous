import { auth0 } from "@/lib/auth0";
import AuthScreen from "@/components/AuthScreen";
import { redirect } from "next/navigation";

export const instant = false;

export default async function Home() {
  const session = await auth0.getSession();

  if (session) redirect("/events");

  return <AuthScreen />;
}
