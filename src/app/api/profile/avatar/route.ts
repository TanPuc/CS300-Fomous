import type { NextRequest } from "next/server";
import { findOwnProfileAvatar } from "@/database";
import { getAuthContext } from "@/lib/current-user";
import { getSignInPicture } from "@/lib/profile";
import { privateJsonError } from "@/server/http";

const headers = { "Cache-Control": "private, no-store", Pragma: "no-cache" };

export async function GET(request: NextRequest) {
  const useSignInPicture = request.nextUrl.searchParams.get("fallback") === "1";
  const context = await getAuthContext(request);
  if (context.status === "guest") {
    return new Response(null, { status: useSignInPicture ? 204 : 401, headers });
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
    return privateJsonError(403, "FORBIDDEN", "Access denied.");
  }

  const image = await findOwnProfileAvatar(context.identity.sub);
  if (!image) {
    const picture =
      useSignInPicture && getSignInPicture(context.identity.picture);
    if (picture) {
      return new Response(null, {
        status: 307,
        headers: { ...headers, Location: picture },
      });
    }
    return new Response(null, { status: useSignInPicture ? 204 : 404, headers });
  }

  return new Response(new Uint8Array(image), {
    headers: {
      ...headers,
      "Content-Type": "image/webp",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
