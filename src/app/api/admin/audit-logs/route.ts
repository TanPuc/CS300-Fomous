import type { NextRequest } from "next/server";
import { listAdminAuditLogs } from "@/database/repositories/admin-audit-logs";
import type { AdminAuditAction } from "@/database/schema";
import {
  isValidAuditAction,
  parsePositiveIntQuery,
} from "@/server/admin-users";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const access = await requireApiRole("platform_admin", request);
  if (access.response) return access.response;

  const params = request.nextUrl.searchParams;
  const search = params.get("search")?.trim() || undefined;

  const rawAction = params.get("action");
  let action: AdminAuditAction | undefined;
  if (rawAction !== null && rawAction !== "" && rawAction !== "all") {
    if (!isValidAuditAction(rawAction)) {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "Unsupported audit action filter.",
      );
    }
    action = rawAction;
  }

  const pageParsed = parsePositiveIntQuery(params.get("page"), "page");
  if (!pageParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", pageParsed.message);
  }

  const limitParsed = parsePositiveIntQuery(params.get("limit"), "limit");
  if (!limitParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", limitParsed.message);
  }

  const result = await listAdminAuditLogs({
    search,
    action,
    page: pageParsed.value,
    limit: limitParsed.value,
  });

  return privateJsonOk(result);
}
