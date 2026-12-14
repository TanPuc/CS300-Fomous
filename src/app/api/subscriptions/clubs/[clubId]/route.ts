import type { NextRequest } from "next/server";
import {
  countSubscribersByClubIds,
  hardDeleteSubscription,
  updateSubscription,
} from "@/database";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import {
  findUnknownKeys,
  parseJsonObject,
  resolveVerifiedClub,
} from "@/server/subscriptions/routeHelpers";

const PATCH_ALLOWED_KEYS = new Set(["notifyEmail"]);

export async function PATCH(
  request: NextRequest,
  context: { params: Promise<{ clubId: string }> },
) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const { clubId } = await context.params;
  if (!clubId?.trim()) {
    return privateJsonError(400, "INVALID_CLUB_ID", "clubId is required.");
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
    const club = await resolveVerifiedClub(clubId);
    if (!club) {
      return privateJsonError(404, "CLUB_NOT_FOUND", "Club not found.");
    }

    const updated = await updateSubscription(auth.context.user.id, club.id, {
      notifyEmail: parsed.body.notifyEmail,
    });
    if (!updated) {
      return privateJsonError(
        404,
        "SUBSCRIPTION_NOT_FOUND",
        "You are not subscribed to this club.",
      );
    }

    return privateJsonOk({
      data: {
        clubId: updated.clubId,
        notifyEmail: updated.notifyEmail,
        subscribedAt: updated.subscribedAt.toISOString(),
      },
    });
  } catch (error) {
    console.error("[PATCH /api/subscriptions/clubs/[clubId]] Error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to update club notification settings.",
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: { params: Promise<{ clubId: string }> },
) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  const { clubId } = await context.params;
  if (!clubId?.trim()) {
    return privateJsonError(400, "INVALID_CLUB_ID", "clubId is required.");
  }

  try {
    const club = await resolveVerifiedClub(clubId);
    if (!club) {
      return privateJsonError(404, "CLUB_NOT_FOUND", "Club not found.");
    }

    await hardDeleteSubscription(auth.context.user.id, club.id);
    const counts = await countSubscribersByClubIds([club.id]);

    return privateJsonOk({
      data: {
        unsubscribed: true,
        clubId: club.id,
      },
      meta: {
        subscriberCount: counts.get(club.id) ?? 0,
      },
    });
  } catch (error) {
    console.error("[DELETE /api/subscriptions/clubs/[clubId]] Error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to unsubscribe from club.",
    );
  }
}
