import type { UserRole } from "@/database/schema";

export type AppRole = "guest" | UserRole;
export type UserRoleRequirement = Exclude<AppRole, "guest">;

export const ROLE_LABELS = {
  guest: "Guest",
  student: "Student",
  club_organizer: "Organizer",
  platform_admin: "Admin",
} satisfies Record<AppRole, string>;

const roles = {
  guest: 0,
  student: 1,
  club_organizer: 2,
  platform_admin: 3,
} satisfies Record<AppRole, number>;

export function hasRole(role: AppRole, minimum: AppRole) {
  return roles[role] >= roles[minimum];
}

const links = [
  { href: "/events", label: "Feed", role: "guest" },
  { href: "/calendar", label: "Calendar", role: "guest" },
  { href: "/subscriptions", label: "Subscriptions", role: "guest" },
  { href: "/dashboard", label: "My Events", role: "student" },
  { href: "/organizer", label: "Organizer", role: "club_organizer" },
  { href: "/admin", label: "Admin", role: "platform_admin" },
] as const satisfies ReadonlyArray<{
  href: string;
  label: string;
  role: AppRole;
}>;

export function getNavigation(role: AppRole) {
  return {
    links: links.filter((link) => hasRole(role, link.role)),
    showProfile: hasRole(role, "student"),
  };
}

export function loginHref(returnTo: string) {
  return "/auth/login?" + new URLSearchParams({ returnTo });
}

export type SessionNoticePath = "/account-suspended" | "/session-expired";

export function resolveAppBaseUrl(origin?: string) {
  if (origin) return origin;
  const configured = process.env.APP_BASE_URL?.split(",")
    .map((entry) => entry.trim())
    .find(Boolean);
  return configured || "http://localhost:3000";
}

export function logoutHref(noticePath: SessionNoticePath, origin?: string) {
  const returnTo = new URL(noticePath, resolveAppBaseUrl(origin)).toString();
  return "/auth/logout?" + new URLSearchParams({ returnTo });
}

/**
 * Auth0 session creation timestamps (`session.internal.createdAt`) have second
 * granularity. Conservatively reject cookies issued in the same second as (or
 * before) the latest status-changing audit entry.
 */
export function isSessionRevoked(
  sessionCreatedAtSeconds: number | null | undefined,
  latestStatusChangeAt: Date | string | null | undefined,
): boolean {
  if (!latestStatusChangeAt) return false;
  const changeMs =
    latestStatusChangeAt instanceof Date
      ? latestStatusChangeAt.getTime()
      : Date.parse(latestStatusChangeAt);
  if (!Number.isFinite(changeMs)) return true;
  if (
    typeof sessionCreatedAtSeconds !== "number" ||
    !Number.isFinite(sessionCreatedAtSeconds)
  ) {
    return true;
  }
  return sessionCreatedAtSeconds <= Math.floor(changeMs / 1000);
}

export function getDefaultAdminEmail() {
  return process.env.DEFAULT_ADMIN_EMAIL?.trim().toLowerCase() || undefined;
}
