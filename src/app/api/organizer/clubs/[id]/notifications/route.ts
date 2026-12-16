import type { NextRequest } from "next/server";
import type { ClubAnnouncementAudience } from "@/database/schema";
import { parsePositiveIntQuery } from "@/server/admin-users";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

const VALID_AUDIENCES = new Set<ClubAnnouncementAudience>([
  "members",
  "subscribers",
  "registrants",
]);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_CLUB_ID", "Invalid club identifier.");
  }

  const sp = request.nextUrl.searchParams;
  try {
    if (sp.get("preview") === "1") {
      const rawAudiences = (sp.get("audiences") ?? "")
        .split(",")
        .map((s) => s.trim())
        .filter((s): s is ClubAnnouncementAudience =>
          VALID_AUDIENCES.has(s as ClubAnnouncementAudience),
        );
      const eventId = sp.get("eventId")?.trim() || null;
      const preview =
        await ClubManagementService.previewClubNotificationAudience(
          auth.context.user,
          id,
          { audiences: rawAudiences, eventId },
        );
      return privateJsonOk(preview, 200);
    }

    const pageParsed = parsePositiveIntQuery(sp.get("page"), "page");
    const limitParsed = parsePositiveIntQuery(sp.get("limit"), "limit");
    const history = await ClubManagementService.listClubNotificationHistory(
      auth.context.user,
      id,
      {
        page: pageParsed.ok ? (pageParsed.value ?? 1) : 1,
        limit: limitParsed.ok ? Math.min(limitParsed.value ?? 15, 100) : 15,
      },
    );
    return privateJsonOk(history, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "GET /api/organizer/clubs/[id]/notifications",
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_CLUB_ID", "Invalid club identifier.");
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const result = await ClubManagementService.sendClubNotification(
      auth.context.user,
      id,
      {
        subject: typeof body.subject === "string" ? body.subject : undefined,
        message: typeof body.message === "string" ? body.message : undefined,
        audiences: Array.isArray(body.audiences)
          ? body.audiences.filter((a): a is string => typeof a === "string")
          : undefined,
        eventId: typeof body.eventId === "string" ? body.eventId : null,
      },
    );
    return privateJsonOk(
      { data: result.announcement, emailDelivery: result.emailDelivery },
      201,
    );
  } catch (error) {
    return mapClubManagementError(
      error,
      "POST /api/organizer/clubs/[id]/notifications",
    );
  }
}
