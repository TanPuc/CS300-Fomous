import type { Metadata } from "next";
import AuthScreen from "@/components/AuthScreen";
import { auth0 } from "@/lib/auth0";

export const instant = false;

export const metadata: Metadata = {
  title: "Create your Fomous account",
  description: "Create an account to follow HCMUS campus events.",
};

export default async function RegisterPage() {
  const session = await auth0.getSession();

  return <AuthScreen email={session?.user.email} mode="register" />;
}
