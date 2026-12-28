import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import { buildUserDigestPreview } from "@/server/notifications/digestService";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  try {
    const data = await buildUserDigestPreview(auth.context.user.id);
    return privateJsonOk({ data }, 200);
  } catch (error) {
    console.error("[GET /api/subscriptions/digest/preview]", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to build email digest preview.",
    );
  }
}
