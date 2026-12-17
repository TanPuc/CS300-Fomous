import type { Metadata } from "next";
import AuthScreen from "@/components/AuthScreen";
import { getAuthContext } from "@/lib/current-user";
import { enforceBrowserSession } from "@/server/authorization";

export const instant = false;

export const metadata: Metadata = {
  title: "Create your Fomous account",
  description: "Create an account to follow HCMUS campus events.",
};

export default async function RegisterPage() {
  const context = await getAuthContext();
  enforceBrowserSession(context);

  return (
    <AuthScreen
      email={context.status === "active" ? context.user.email : undefined}
      mode="register"
    />
  );
}
