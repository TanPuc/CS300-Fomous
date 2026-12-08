import type { NextRequest } from "next/server";
import { findOwnProfileAvatar } from "@/database";
import { auth0 } from "@/lib/auth0";
import { getSignInPicture } from "@/lib/profile";

const headers = { "Cache-Control": "private, no-store" };

export async function GET(request: NextRequest) {
  const useSignInPicture = request.nextUrl.searchParams.get("fallback") === "1";
  const user = (await auth0.getSession())?.user;
  if (!user?.sub) {
    return new Response(null, { status: useSignInPicture ? 204 : 401, headers });
  }

  const image = await findOwnProfileAvatar(user.sub);
  if (!image) {
    const picture = useSignInPicture && getSignInPicture(user.picture);
    if (picture) {
      return new Response(null, { status: 307, headers: { ...headers, Location: picture } });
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
