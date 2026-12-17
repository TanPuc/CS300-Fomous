import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

const STATUS_ACTIONS = new Set(["approve", "reject", "suspend", "reactivate"]);

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_CLUB_ID", "Invalid club identifier.");
  }

  try {
    const club = await ClubManagementService.getAdminClubById(id);
    return privateJsonOk({ data: club }, 200);
  } catch (error) {
    return mapClubManagementError(error, "GET /api/admin/clubs/[id]");
  }
}

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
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
    const rawAction = typeof body.action === "string" ? body.action : null;
    if (rawAction && rawAction !== "update") {
      if (!STATUS_ACTIONS.has(rawAction)) {
        return privateJsonError(
          400,
          "UNSUPPORTED_ACTION",
          "Unsupported club moderation action.",
        );
      }
      const result = await ClubManagementService.moderateClubStatus(
        auth.context.user,
        id,
        {
          action: rawAction as "approve" | "reject" | "suspend" | "reactivate",
          reason: typeof body.reason === "string" ? body.reason : null,
        },
      );
      return privateJsonOk(
        { data: result.club, emailDelivery: result.emailDelivery },
        200,
      );
    }

    const updated = await ClubManagementService.updateClubAsAdmin(
      auth.context.user,
      id,
      {
        name: typeof body.name === "string" ? body.name : undefined,
        slug: typeof body.slug === "string" ? body.slug : null,
        category: typeof body.category === "string" ? body.category : null,
        description: typeof body.description === "string" ? body.description : null,
        logoUrl: typeof body.logoUrl === "string" ? body.logoUrl : null,
        websiteUrl: typeof body.websiteUrl === "string" ? body.websiteUrl : null,
        contactEmail:
          typeof body.contactEmail === "string" ? body.contactEmail : null,
        feedSource: typeof body.feedSource === "string" ? body.feedSource : null,
      },
    );
    return privateJsonOk({ data: updated }, 200);
  } catch (error) {
    return mapClubManagementError(error, "PATCH /api/admin/clubs/[id]");
  }
}
