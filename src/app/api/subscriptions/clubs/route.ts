import type { NextRequest } from "next/server";
import {
  countSubscribersByClubIds,
  upsertSubscription,
} from "@/database";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import {
  findUnknownKeys,
  parseJsonObject,
  resolveVerifiedClub,
} from "@/server/subscriptions/routeHelpers";

const ALLOWED_KEYS = new Set(["clubId", "notifyEmail"]);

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

  const rawClubId = parsed.body.clubId;
  if (typeof rawClubId !== "string" || !rawClubId.trim()) {
    return privateJsonError(400, "INVALID_CLUB_ID", "clubId is required.");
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
    const club = await resolveVerifiedClub(rawClubId);
    if (!club) {
      return privateJsonError(
        404,
        "CLUB_NOT_FOUND",
        "Club not found or not verified.",
      );
    }

    const subscription = await upsertSubscription({
      userId: auth.context.user.id,
      clubId: club.id,
      notifyEmail: rawNotifyEmail ?? true,
    });
    const counts = await countSubscribersByClubIds([club.id]);

    return privateJsonOk({
      data: {
        clubId: subscription.clubId,
        notifyEmail: subscription.notifyEmail,
        subscribedAt: subscription.subscribedAt.toISOString(),
      },
      meta: {
        subscriberCount: counts.get(club.id) ?? 0,
      },
    });
  } catch (error) {
    console.error("[POST /api/subscriptions/clubs] Unexpected error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to subscribe to club.",
    );
  }
}
