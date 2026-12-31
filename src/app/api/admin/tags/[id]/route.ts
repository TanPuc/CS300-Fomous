import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import {
  deleteOrDeactivateAdminTag,
  TagTaxonomyError,
  updateAdminTag,
} from "@/server/admin-tags";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("platform_admin", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_TAG_ID", "Invalid tag identifier.");
  }

  let body: {
    name?: string;
    description?: string | null;
    color?: string | null;
    isActive?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const updated = await updateAdminTag(id, body);
    return privateJsonOk(
      { data: updated, message: "Tag taxonomy saved successfully." },
      200,
    );
  } catch (error) {
    if (error instanceof TagTaxonomyError) {
      return privateJsonError(error.status, error.code, error.message);
    }
    console.error("[PATCH /api/admin/tags/[id]]", error);
    return privateJsonError(500, "INTERNAL_SERVER_ERROR", "Failed to update tag.");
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
    return privateJsonError(400, "INVALID_TAG_ID", "Invalid tag identifier.");
  }

  try {
    const result = await deleteOrDeactivateAdminTag(id);
    return privateJsonOk(
      {
        data: result,
        message:
          result.action === "deactivated"
            ? `Tag "${result.tag.name}" deactivated from active discovery.`
            : `Tag "${result.tag.name}" deleted.`,
      },
      200,
    );
  } catch (error) {
    if (error instanceof TagTaxonomyError) {
      return privateJsonError(error.status, error.code, error.message);
    }
    console.error("[DELETE /api/admin/tags/[id]]", error);
    return privateJsonError(500, "INTERNAL_SERVER_ERROR", "Failed to delete tag.");
  }
}
