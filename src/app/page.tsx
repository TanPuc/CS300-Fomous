import { auth0 } from "@/lib/auth0";
import LoginCard from "@/components/LoginCard";

export const instant = false;

export default async function Home() {
  const session = await auth0.getSession();

  return <LoginCard email={session?.user.email} />;
}
