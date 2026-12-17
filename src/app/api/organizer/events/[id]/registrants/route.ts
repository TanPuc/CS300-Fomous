import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

function parsePositiveInt(raw: string | null, fallback: number): number {
  if (!raw) return fallback;
  const num = Number(raw);
  return Number.isInteger(num) && num >= 1 ? num : fallback;
}

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  const sp = request.nextUrl.searchParams;
  const search = sp.get("search") ?? undefined;
  const format = sp.get("format");

  try {
    if (format === "csv") {
      const { filename, csv } =
        await EventManagementService.exportManagedEventRegistrantsCsv(
          auth.context.user,
          id,
          search,
        );
      return new Response(`\uFEFF${csv}`, {
        status: 200,
        headers: {
          "Content-Type": "text/csv; charset=utf-8",
          "Content-Disposition": `attachment; filename="${filename}"`,
          "Cache-Control": "private, no-store",
          "X-Content-Type-Options": "nosniff",
        },
      });
    }

    const result = await EventManagementService.listManagedEventRegistrants(
      auth.context.user,
      id,
      {
        search,
        page: parsePositiveInt(sp.get("page"), 1),
        limit: Math.min(parsePositiveInt(sp.get("limit"), 10), 100),
      },
    );
    return privateJsonOk(result, 200);
  } catch (error) {
    return mapEventManagementError(
      error,
      "GET /api/organizer/events/[id]/registrants",
    );
  }
}
