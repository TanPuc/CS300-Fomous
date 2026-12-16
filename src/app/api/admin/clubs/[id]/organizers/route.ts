import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function POST(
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

  const userId = typeof body.userId === "string" ? body.userId : "";
  if (!isUuid(userId)) {
    return privateJsonError(400, "INVALID_USER_ID", "Provide a valid user ID.");
  }

  try {
    const club = await ClubManagementService.assignClubOrganizer(
      auth.context.user,
      id,
      {
        userId,
        elevateIfStudent: Boolean(body.elevateIfStudent),
        sessionCreatedAt: auth.context.sessionCreatedAt,
      },
    );
    return privateJsonOk({ data: club }, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "POST /api/admin/clubs/[id]/organizers",
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_CLUB_ID", "Invalid club identifier.");
  }

  let userId = request.nextUrl.searchParams.get("userId") ?? "";
  if (!userId) {
    try {
      const body = (await request.json()) as { userId?: string } | null;
      userId = body?.userId ?? "";
    } catch {
      // handled below
    }
  }
  if (!isUuid(userId)) {
    return privateJsonError(400, "INVALID_USER_ID", "Provide a valid user ID.");
  }

  try {
    const club = await ClubManagementService.removeClubOrganizer(
      auth.context.user,
      id,
      userId,
    );
    return privateJsonOk({ data: club }, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "DELETE /api/admin/clubs/[id]/organizers",
    );
  }
}
