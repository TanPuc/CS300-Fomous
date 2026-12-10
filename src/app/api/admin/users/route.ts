import type { NextRequest } from "next/server";
import {
  listAdminUsers,
  type AdminUserSortKey,
  type AdminUserStatusFilter,
} from "@/database/repositories/admin-audit-logs";
import {
  ADMIN_USER_SORT_KEYS,
  isValidUserRole,
  parsePositiveIntQuery,
} from "@/server/admin-users";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const access = await requireApiRole("platform_admin", request);
  if (access.response) return access.response;

  const params = request.nextUrl.searchParams;
  const search =
    (params.get("search") ?? params.get("q"))?.trim() || undefined;

  const rawRole = params.get("role");
  let role;
  if (rawRole !== null && rawRole !== "" && rawRole !== "all") {
    if (!isValidUserRole(rawRole)) {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "role must be student, club_organizer, or platform_admin.",
      );
    }
    role = rawRole;
  }

  const rawStatus = params.get("status");
  let status: AdminUserStatusFilter | undefined;
  if (rawStatus !== null && rawStatus !== "" && rawStatus !== "all") {
    if (rawStatus !== "active" && rawStatus !== "suspended") {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "status must be active or suspended.",
      );
    }
    status = rawStatus;
  }

  const rawSortBy = params.get("sortBy");
  let sortBy: AdminUserSortKey = "createdAt";
  if (rawSortBy !== null && rawSortBy !== "") {
    if (!(ADMIN_USER_SORT_KEYS as readonly string[]).includes(rawSortBy)) {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "Unsupported sortBy field.",
      );
    }
    sortBy = rawSortBy as AdminUserSortKey;
  }

  const rawSortOrder = params.get("sortOrder");
  let sortOrder: "asc" | "desc" = "desc";
  if (rawSortOrder !== null && rawSortOrder !== "") {
    if (rawSortOrder !== "asc" && rawSortOrder !== "desc") {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "sortOrder must be asc or desc.",
      );
    }
    sortOrder = rawSortOrder;
  }

  const pageParsed = parsePositiveIntQuery(params.get("page"), "page");
  if (!pageParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", pageParsed.message);
  }

  const limitParsed = parsePositiveIntQuery(params.get("limit"), "limit");
  if (!limitParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", limitParsed.message);
  }

  const result = await listAdminUsers({
    search,
    role,
    status,
    sortBy,
    sortOrder,
    page: pageParsed.value,
    limit: limitParsed.value,
  });

  return privateJsonOk(result);
}
