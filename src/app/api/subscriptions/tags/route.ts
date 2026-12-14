import type { NextRequest } from "next/server";
import {
  countFollowersByTagIds,
  upsertTagSubscription,
} from "@/database";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import {
  findUnknownKeys,
  parseJsonObject,
  resolveActiveTag,
} from "@/server/subscriptions/routeHelpers";

const ALLOWED_KEYS = new Set(["tagId", "notifyEmail"]);

export async function POST(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const parsed = await parseJsonObject(request);
  if (!parsed.ok) return parsed.response;

  const unknown = findUnknownKeys(parsed.body, ALLOWED_KEYS);
  if (unknown.length > 0) {
    return privateJsonError(
      400,
      "UNKNOWN_FIELDS",
      `Unsupported field(s): ${unknown.join(", ")}.`,
    );
  }

  const rawTagId = parsed.body.tagId;
  if (typeof rawTagId !== "string" || !rawTagId.trim()) {
    return privateJsonError(400, "INVALID_TAG_ID", "tagId is required.");
  }

  const rawNotifyEmail = parsed.body.notifyEmail;
  if (rawNotifyEmail !== undefined && typeof rawNotifyEmail !== "boolean") {
    return privateJsonError(
      400,
      "INVALID_NOTIFY_EMAIL",
      "notifyEmail must be a boolean.",
    );
  }

  try {
    const tag = await resolveActiveTag(rawTagId);
    if (!tag) {
      return privateJsonError(
        404,
        "TAG_NOT_FOUND",
        "Tag not found or inactive.",
      );
    }

    const subscription = await upsertTagSubscription({
      userId: auth.context.user.id,
      tagId: tag.id,
      notifyEmail: rawNotifyEmail ?? true,
    });
    const counts = await countFollowersByTagIds([tag.id]);

    return privateJsonOk({
      data: {
        tagId: subscription.tagId,
        notifyEmail: subscription.notifyEmail,
        subscribedAt: subscription.subscribedAt.toISOString(),
      },
      meta: {
        followerCount: counts.get(tag.id) ?? 0,
      },
    });
  } catch (error) {
    console.error("[POST /api/subscriptions/tags] Unexpected error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to follow tag.",
    );
  }
}
