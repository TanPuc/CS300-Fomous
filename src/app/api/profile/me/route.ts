import type { NextRequest } from "next/server";
import { getAuthContext } from "@/lib/current-user";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(request: NextRequest) {
  const context = await getAuthContext(request);
  if (context.status === "guest") {
    return privateJsonError(401, "UNAUTHORIZED", "Authentication required.");
  }
  if (context.status === "suspended") {
    return privateJsonError(
      403,
      "ACCOUNT_SUSPENDED",
      "Your account has been suspended.",
    );
  }
  if (context.status === "revoked") {
    return privateJsonError(
      403,
      "SESSION_REVOKED",
      "Your session is no longer valid. Please sign in again.",
    );
  }
  if (context.status !== "active") {
    return privateJsonError(
      403,
      "FORBIDDEN",
      "You do not have permission to view this profile.",
    );
  }

  return privateJsonOk({
    data: {
      id: context.user.id,
      fullName: context.user.fullName,
      email: context.identity.email || context.user.email,
      role: context.role,
      studentId: context.user.studentId ?? null,
      faculty: context.user.faculty ?? null,
      hasAvatar: context.user.hasAvatar,
    },
  });
}
