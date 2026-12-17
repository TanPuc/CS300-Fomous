import type { NextRequest } from "next/server";
import type { ClubAuditAction } from "@/database/schema";
import { parsePositiveIntQuery } from "@/server/admin-users";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

const VALID_CLUB_AUDIT_ACTIONS = new Set<string>([
  "created",
  "proposed",
  "updated",
  "approved",
  "rejected",
  "suspended",
  "reactivated",
  "organizer_assigned",
  "organizer_removed",
  "member_added",
  "member_removed",
  "member_updated",
]);

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const sp = request.nextUrl.searchParams;
  const search = sp.get("search")?.trim() || undefined;
  const rawAction = sp.get("action");
  let action: ClubAuditAction | undefined;
  if (rawAction && rawAction !== "all") {
    if (!VALID_CLUB_AUDIT_ACTIONS.has(rawAction)) {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "Unsupported club audit action filter.",
      );
    }
    action = rawAction as ClubAuditAction;
  }

  const pageParsed = parsePositiveIntQuery(sp.get("page"), "page");
  if (!pageParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", pageParsed.message);
  }
  const limitParsed = parsePositiveIntQuery(sp.get("limit"), "limit");
  if (!limitParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", limitParsed.message);
  }

  try {
    const result = await ClubManagementService.listAdminClubAuditLogs({
      search,
      action,
      page: pageParsed.value ?? 1,
      limit: Math.min(limitParsed.value ?? 20, 100),
    });
    return privateJsonOk(result, 200);
  } catch (error) {
    return mapClubManagementError(error, "GET /api/admin/club-audit-logs");
  }
}
