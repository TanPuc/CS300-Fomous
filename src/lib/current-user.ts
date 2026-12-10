import { auth0 } from "@/lib/auth0";
import type { NextRequest } from "next/server";
import {
  bindAuth0Profile,
  findProfileBySubject,
  promoteDefaultAdmin,
} from "@/database/repositories/users";
import { getDefaultAdminEmail } from "@/lib/rbac";

export type AuthContext = Awaited<ReturnType<typeof getAuthContext>>;

export async function getAuthContext(request?: NextRequest) {
  const session = request
    ? await auth0.getSession(request)
    : await auth0.getSession();
  if (!session?.user.sub) return { status: "guest", role: "guest" } as const;

  const identity = session.user;
  const verifiedEmail =
    identity.email_verified === true ? identity.email?.trim() : undefined;
  const defaultAdmin = Boolean(
    verifiedEmail && verifiedEmail.toLowerCase() === getDefaultAdminEmail(),
  );
  let user = await findProfileBySubject(identity.sub);

  if (!user && verifiedEmail) {
    user = await bindAuth0Profile({
      subject: identity.sub,
      email: verifiedEmail,
      fullName:
        identity.name?.trim().slice(0, 100) || verifiedEmail.slice(0, 100),
      defaultAdmin,
    });
  } else if (
    user?.active &&
    user.role !== "platform_admin" &&
    defaultAdmin &&
    verifiedEmail &&
    user.email.toLowerCase() === verifiedEmail.toLowerCase()
  ) {
    user = await promoteDefaultAdmin(identity.sub, verifiedEmail);
  }

  if (!user?.active) return { status: "denied", role: "guest" } as const;
  return { status: "active", role: user.role, user, identity } as const;
}

// Public event pages can still show their public content during a database error.
export async function getPublicViewer() {
  try {
    return await getAuthContext();
  } catch {
    return { status: "denied", role: "guest" } as const;
  }
}

export async function requireCurrentDbUser(request: NextRequest) {
  const context = await getAuthContext(request);
  if (context.status === "guest") throw new Error("UNAUTHENTICATED");
  if (context.status === "denied") throw new Error("FORBIDDEN");
  return context.user;
}
