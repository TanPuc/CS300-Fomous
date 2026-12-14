import { auth0 } from "@/lib/auth0";
import type { NextRequest } from "next/server";
import {
  bindAuth0Profile,
  findProfileBySubject,
  promoteDefaultAdmin,
  recordLastLoginIfNewer,
} from "@/database/repositories/users";
import { getDefaultAdminEmail, isSessionRevoked } from "@/lib/rbac";

export type AuthContext = Awaited<ReturnType<typeof getAuthContext>>;

export async function getAuthContext(request?: NextRequest) {
  const session = request
    ? await auth0.getSession(request)
    : await auth0.getSession();
  if (!session?.user.sub) return { status: "guest", role: "guest" } as const;

  const identity = session.user;
  const sessionCreatedAt =
    typeof session.internal?.createdAt === "number" &&
    Number.isFinite(session.internal.createdAt)
      ? session.internal.createdAt
      : null;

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
    user.email.toLowerCase() === verifiedEmail.toLowerCase() &&
    !user.hasRoleAuditHistory
  ) {
    user = await promoteDefaultAdmin(identity.sub, verifiedEmail);
  }

  if (!user) return { status: "denied", role: "guest" } as const;
  if (!user.active) return { status: "suspended", role: "guest" } as const;
  if (isSessionRevoked(sessionCreatedAt, user.latestStatusChangeAt)) {
    return { status: "revoked", role: "guest" } as const;
  }

  if (sessionCreatedAt !== null) {
    const loginAt = new Date(sessionCreatedAt * 1000);
    const recordedLoginMs =
      user.lastLoginAt instanceof Date
        ? user.lastLoginAt.getTime()
        : user.lastLoginAt
          ? Date.parse(user.lastLoginAt)
          : NaN;
    if (
      !Number.isFinite(recordedLoginMs) ||
      loginAt.getTime() > recordedLoginMs
    ) {
      await recordLastLoginIfNewer(user.id, loginAt);
    }
  }

  return {
    status: "active",
    role: user.role,
    user,
    identity,
    sessionCreatedAt,
  } as const;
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
  if (context.status !== "active") throw new Error("FORBIDDEN");
  return context.user;
}
