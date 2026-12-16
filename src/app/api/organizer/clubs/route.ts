import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  try {
    const result = await ClubManagementService.listOrganizerClubs(
      auth.context.user,
    );
    return privateJsonOk(result, 200);
  } catch (error) {
    return mapClubManagementError(error, "GET /api/organizer/clubs");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const created = await ClubManagementService.proposeClubAsOrganizer(
      auth.context.user,
      {
        name: typeof body.name === "string" ? body.name : undefined,
        slug: typeof body.slug === "string" ? body.slug : null,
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
    return privateJsonOk({ data: created }, 201);
  } catch (error) {
    return mapClubManagementError(error, "POST /api/organizer/clubs");
  }
}
