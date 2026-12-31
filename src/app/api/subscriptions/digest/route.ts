import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import {
  DigestValidationError,
  getUserDigestPreferences,
  updateUserDigestPreferences,
} from "@/server/notifications/digestService";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  try {
    const data = await getUserDigestPreferences(auth.context.user.id);
    return privateJsonOk({ data }, 200);
  } catch (error) {
    console.error("[GET /api/subscriptions/digest]", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to load email digest preferences.",
    );
  }
}

export async function PATCH(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  let body: {
    frequency?: string;
    drlOnly?: boolean;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const data = await updateUserDigestPreferences(auth.context.user.id, body);
    return privateJsonOk({ data, message: "Digest preferences saved." }, 200);
  } catch (error) {
    if (error instanceof DigestValidationError) {
      return privateJsonError(400, "VALIDATION_ERROR", error.message);
    }
    console.error("[PATCH /api/subscriptions/digest]", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to save email digest preferences.",
    );
  }
}
