import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import {
  createAdminTag,
  listAdminTags,
  TagTaxonomyError,
} from "@/server/admin-tags";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  try {
    const items = await listAdminTags();
    return privateJsonOk({ data: items }, 200);
  } catch (error) {
    console.error("[GET /api/admin/tags]", error);
    return privateJsonError(500, "INTERNAL_SERVER_ERROR", "Failed to load tags.");
  }
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  let body: {
    name?: string;
    description?: string | null;
    color?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const created = await createAdminTag(auth.context.user.id, body);
    return privateJsonOk(
      { data: created, message: "Tag taxonomy saved successfully." },
      201,
    );
  } catch (error) {
    if (error instanceof TagTaxonomyError) {
      return privateJsonError(error.status, error.code, error.message);
    }
    console.error("[POST /api/admin/tags]", error);
    return privateJsonError(500, "INTERNAL_SERVER_ERROR", "Failed to create tag.");
  }
}
