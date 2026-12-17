import type { NextRequest } from "next/server";
import { parsePositiveIntQuery } from "@/server/admin-users";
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

  const sp = request.nextUrl.searchParams;
  const search = sp.get("search") ?? undefined;
  const format = sp.get("format");

  try {
    if (format === "csv") {
      const { filename, csv } =
        await ClubManagementService.exportClubRosterCsv(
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

    const rawRole = sp.get("role") ?? "all";
    const roleFilter =
      rawRole === "member" || rawRole === "organizer" ? rawRole : "all";
    const pageParsed = parsePositiveIntQuery(sp.get("page"), "page");
    const limitParsed = parsePositiveIntQuery(sp.get("limit"), "limit");

    const result = await ClubManagementService.listClubRoster(
      auth.context.user,
      id,
      {
        roleFilter,
        search,
        page: pageParsed.ok ? (pageParsed.value ?? 1) : 1,
        limit: limitParsed.ok ? Math.min(limitParsed.value ?? 20, 100) : 20,
      },
    );
    return privateJsonOk(result, 200);
  } catch (error) {
    return mapClubManagementError(
      error,
      "GET /api/organizer/clubs/[id]/members",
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
    const member = await ClubManagementService.addClubMember(
      auth.context.user,
      id,
      {
        userId: typeof body.userId === "string" ? body.userId : "",
        memberTitle:
          typeof body.memberTitle === "string" ? body.memberTitle : null,
        notes: typeof body.notes === "string" ? body.notes : null,
      },
    );
    return privateJsonOk({ data: member }, 201);
  } catch (error) {
    return mapClubManagementError(
      error,
      "POST /api/organizer/clubs/[id]/members",
    );
  }
}
