import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string; membershipId: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id, membershipId } = await context.params;
  if (!isUuid(id) || !isUuid(membershipId)) {
    return privateJsonError(400, "INVALID_IDENTIFIER", "Invalid identifier.");
  }

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const updated = await ClubManagementService.updateClubMember(
      auth.context.user,
      id,
      membershipId,
      {
        memberTitle:
          typeof body.memberTitle === "string" ? body.memberTitle : null,
        notes: typeof body.notes === "string" ? body.notes : null,
      },
    );
    return privateJsonOk({ data: updated }, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "PATCH /api/organizer/clubs/[id]/members/[membershipId]",
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string; membershipId: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id, membershipId } = await context.params;
  if (!isUuid(id) || !isUuid(membershipId)) {
    return privateJsonError(400, "INVALID_IDENTIFIER", "Invalid identifier.");
  }

  try {
    await ClubManagementService.removeClubMember(
      auth.context.user,
      id,
      membershipId,
    );
    return privateJsonOk({ ok: true }, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "DELETE /api/organizer/clubs/[id]/members/[membershipId]",
    );
  }
}
