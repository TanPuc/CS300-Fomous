import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { privateJsonError, privateJsonOk } from "@/server/http";
import { getUserSubscriptionSummary } from "@/server/subscriptions/subscriptionService";

export async function GET(request: NextRequest) {
  const auth = await requireApiRole("student", request);
  if (auth.response) return auth.response;

  try {
    const summary = await getUserSubscriptionSummary(auth.context.user.id);
    return privateJsonOk({ data: summary.state });
  } catch (error) {
    console.error("[GET /api/subscriptions] Unexpected error:", error);
    return privateJsonError(
      500,
      "INTERNAL_SERVER_ERROR",
      "Unable to load your subscriptions.",
    );
  }
}
