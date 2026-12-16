import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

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

  try {
    const club = await ClubManagementService.getOrganizerClubDetail(
      auth.context.user,
      id,
    );
    return privateJsonOk({ data: club }, 200);
  } catch (error) {
    return mapClubManagementError(error, "GET /api/organizer/clubs/[id]");
  }
}

export async function PATCH(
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
    const updated = await ClubManagementService.updateClubProfileAsOrganizer(
      auth.context.user,
      id,
      {
        name: typeof body.name === "string" ? body.name : undefined,
        category: typeof body.category === "string" ? body.category : null,
        description:
          typeof body.description === "string" ? body.description : null,
        logoUrl: typeof body.logoUrl === "string" ? body.logoUrl : null,
        websiteUrl: typeof body.websiteUrl === "string" ? body.websiteUrl : null,
        contactEmail:
          typeof body.contactEmail === "string" ? body.contactEmail : null,
        feedSource: typeof body.feedSource === "string" ? body.feedSource : null,
      },
    );
    return privateJsonOk({ data: updated }, 200);
  } catch (error) {
    return mapClubManagementError(error, "PATCH /api/organizer/clubs/[id]");
  }
}
