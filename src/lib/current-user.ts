import { auth0 } from "@/lib/auth0";
import { createUser, findUserByEmail } from "@/database/repositories/users";
import type { SafeUser } from "@/database/schema";

export async function getCurrentDbUser(): Promise<SafeUser | null> {
  const session = await auth0.getSession();
  const email = session?.user?.email;
  if (!email) return null;
  return findUserByEmail(email);
}

export async function requireCurrentDbUser(): Promise<SafeUser> {
  const session = await auth0.getSession();
  const email = session?.user?.email;
  if (!session || !email) {
    throw new Error("UNAUTHENTICATED");
  }

  const existing = await findUserByEmail(email);
  if (existing) return existing;

  const fullName =
    (typeof session.user.name === "string" && session.user.name.trim()) ||
    email.split("@")[0] ||
    "Fomous User";

  try {
    return await createUser({
      email,
      fullName,
      avatarUrl:
        typeof session.user.picture === "string" ? session.user.picture : null,
      role: "student",
      emailVerifiedAt: session.user.email_verified ? new Date() : null,
      lastLoginAt: new Date(),
      isActive: true,
    });
  } catch {
    // Race: another request created the user.
    const raced = await findUserByEmail(email);
    if (!raced) throw new Error("FAILED_TO_RESOLVE_USER");
    return raced;
  }
}
