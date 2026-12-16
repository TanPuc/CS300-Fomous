import type { NextRequest } from "next/server";
import type { ClubStatus } from "@/database/schema";
import { parsePositiveIntQuery } from "@/server/admin-users";
import { requireApiRole } from "@/server/authorization";
import { ClubManagementService } from "@/server/clubs/clubManagementService";
import { mapClubManagementError } from "@/server/clubs/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

const VALID_CLUB_STATUSES = new Set(["all", "pending", "verified", "suspended"]);

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const sp = request.nextUrl.searchParams;
  const search = sp.get("search") ?? undefined;
  const rawStatus = sp.get("status") ?? "all";
  if (!VALID_CLUB_STATUSES.has(rawStatus)) {
    return privateJsonError(400, "INVALID_QUERY", "Unsupported club status filter.");
  }
  const category = sp.get("category") ?? undefined;

  const pageParsed = parsePositiveIntQuery(sp.get("page"), "page");
  if (!pageParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", pageParsed.message);
  }
  const limitParsed = parsePositiveIntQuery(sp.get("limit"), "limit");
  if (!limitParsed.ok) {
    return privateJsonError(400, "INVALID_QUERY", limitParsed.message);
  }

  try {
    const result = await ClubManagementService.listAdminClubs({
      search,
      status: rawStatus as ClubStatus | "all",
      category,
      page: pageParsed.value ?? 1,
      limit: Math.min(limitParsed.value ?? 12, 100),
    });
    return privateJsonOk(result, 200);
  } catch (error) {
    return mapClubManagementError(error, "GET /api/admin/clubs");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  let body: Record<string, unknown>;
  try {
    body = (await request.json()) as Record<string, unknown>;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const created = await ClubManagementService.createClubAsAdmin(
      auth.context.user,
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
        initialStatus: body.initialStatus === "pending" ? "pending" : "verified",
        organizerIds: Array.isArray(body.organizerIds)
          ? body.organizerIds.filter((id): id is string => typeof id === "string")
          : undefined,
        elevateStudentsToOrganizer: Boolean(body.elevateStudentsToOrganizer),
        sessionCreatedAt: auth.context.sessionCreatedAt,
      },
    );
    return privateJsonOk({ data: created }, 201);
  } catch (error) {
    return mapClubManagementError(error, "POST /api/admin/clubs");
  }
}
