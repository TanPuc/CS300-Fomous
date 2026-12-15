import type { NextRequest } from "next/server";
import type { EventLifecycleStatus, EventPublicationStatus } from "@/database/schema";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonOk } from "@/server/http";

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : fallback;
}

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  try {
    const sp = request.nextUrl.searchParams;
    const rawStatus = sp.get("status") ?? "all";
    const status: EventPublicationStatus | "all" =
      rawStatus === "draft" || rawStatus === "published" || rawStatus === "cancelled"
        ? rawStatus
        : "all";

    const rawLifecycle = sp.get("lifecycle") ?? "all";
    const lifecycle: EventLifecycleStatus | "all" =
      rawLifecycle === "upcoming" ||
      rawLifecycle === "happening_now" ||
      rawLifecycle === "archived"
        ? rawLifecycle
        : "all";

    const result = await EventManagementService.listManagedEvents(
      auth.context.user,
      {
        scope: "admin",
        search: sp.get("search") ?? undefined,
        clubId: sp.get("clubId") ?? undefined,
        status,
        lifecycle,
        page: parsePositiveInt(sp.get("page"), 1),
        limit: Math.min(parsePositiveInt(sp.get("limit"), 12), 50),
      },
    );

    return privateJsonOk(result, 200);
  } catch (error) {
    return mapEventManagementError(error, "GET /api/admin/events");
  }
}
