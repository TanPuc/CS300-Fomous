import type { NextRequest } from "next/server";
import {
  countFollowersByTagIds,
  hardDeleteTagSubscription,
  updateTagSubscription,
} from "@/database";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import {
  findUnknownKeys,
  parseJsonObject,
  resolveActiveTag,
} from "@/server/subscriptions/routeHelpers";

const PATCH_ALLOWED_KEYS = new Set(["notifyEmail"]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ tagId: string }> },
) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const { tagId } = await context.params;
  if (!tagId?.trim()) {
    return privateJsonError(400, "INVALID_TAG_ID", "tagId is required.");
  }

  const parsed = await parseJsonObject(request);
  if (!parsed.ok) return parsed.response;

  const unknown = findUnknownKeys(parsed.body, PATCH_ALLOWED_KEYS);
  if (unknown.length > 0) {
    return privateJsonError(
      400,
      "UNKNOWN_FIELDS",
      `Unsupported field(s): ${unknown.join(", ")}.`,
    );
  }

  if (typeof parsed.body.notifyEmail !== "boolean") {
    return privateJsonError(
      400,
      "INVALID_NOTIFY_EMAIL",
      "notifyEmail must be a boolean.",
    );
  }

  try {
    const tag = await resolveActiveTag(tagId);
    if (!tag) {
      return privateJsonError(404, "TAG_NOT_FOUND", "Tag not found.");
    }

    const updated = await updateTagSubscription(auth.context.user.id, tag.id, {
      notifyEmail: parsed.body.notifyEmail,
    });
    if (!updated) {
      return privateJsonError(
        404,
        "SUBSCRIPTION_NOT_FOUND",
        "You are not following this tag.",
      );
    }

    return privateJsonOk({
      data: {
        tagId: updated.tagId,
        notifyEmail: updated.notifyEmail,
        subscribedAt: updated.subscribedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("[PATCH /api/subscriptions/tags/[tagId]] Error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to update tag notification settings.",
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ tagId: string }> },
) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const { tagId } = await context.params;
  if (!tagId?.trim()) {
    return privateJsonError(400, "INVALID_TAG_ID", "tagId is required.");
  }

  try {
    const tag = await resolveActiveTag(tagId);
    if (!tag) {
      return privateJsonError(404, "TAG_NOT_FOUND", "Tag not found.");
    }

    await hardDeleteTagSubscription(auth.context.user.id, tag.id);
    const counts = await countFollowersByTagIds([tag.id]);

    return privateJsonOk({
      data: {
        unfollowed: true,
        tagId: tag.id,
      },
      meta: {
        followerCount: counts.get(tag.id) ?? 0,
      },
    });
  } catch (error) {
    console.error("[DELETE /api/subscriptions/tags/[tagId]] Error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to unfollow tag.",
    );
  }
}
