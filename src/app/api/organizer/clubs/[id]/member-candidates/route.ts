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

  const query = request.nextUrl.searchParams.get("q") ?? "";

  try {
    const candidates = await ClubManagementService.searchStudentCandidates(
      auth.context.user,
      id,
      query,
    );
    return privateJsonOk({ data: candidates }, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "GET /api/organizer/clubs/[id]/member-candidates",
    );
  }
}
