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

export function getDefaultAdminEmail() {
  return process.env.DEFAULT_ADMIN_EMAIL?.trim().toLowerCase() || undefined;
}
