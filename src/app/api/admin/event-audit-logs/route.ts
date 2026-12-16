import type { NextRequest } from "next/server";
import { listEventAuditLogs } from "@/database";
import type { EventAuditAction } from "@/database/schema";
import { parsePositiveIntQuery } from "@/server/admin-users";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";

const VALID_EVENT_AUDIT_ACTIONS = new Set<string>([
  "created",
  "updated",
  "published",
  "cancelled",
  "soft_deleted",
  "hard_deleted",
  "resources_updated",
]);

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const sp = request.nextUrl.searchParams;
  const search = sp.get("search")?.trim() || undefined;
  const rawAction = sp.get("action");
  let action: EventAuditAction | undefined;
  if (rawAction && rawAction !== "all") {
    if (!VALID_EVENT_AUDIT_ACTIONS.has(rawAction)) {
      return privateJsonError(
        400,
        "INVALID_QUERY",
        "Unsupported event audit action filter.",
      );
    }
    action = rawAction as EventAuditAction;
  }

  const pageParsed = parsePositiveIntQuery(sp.get("page"), "page");
  if (!pageParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", pageParsed.message);
  }
  const limitParsed = parsePositiveIntQuery(sp.get("limit"), "limit");
  if (!limitParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", limitParsed.message);
  }

  const result = await listEventAuditLogs({
    search,
    action,
    page: pageParsed.value ?? 1,
    limit: Math.min(limitParsed.value ?? 20, 100),
  });

  return privateJsonOk(
    {
      items: result.items.map((row) => ({
        id: row.id,
        eventId: row.eventId,
        clubId: row.clubId,
        actorRole: row.actorRole,
        actorNameSnapshot: row.actorNameSnapshot,
        actorEmailSnapshot: row.actorEmailSnapshot,
        eventTitleSnapshot: row.eventTitleSnapshot,
        action: row.action,
        reason: row.reason,
        metadata: row.metadata ?? null,
        createdAt: row.createdAt.toISOString(),
      })),
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
    },
    200,
  );
}
