import { NextRequest, NextResponse } from "next/server";
import { auth0 } from "./lib/auth0";

export async function middleware(request: NextRequest) {
  // Public hero visual used on the login and registration screens.
  if (request.nextUrl.pathname === "/bn2-1.jpg") {
    return NextResponse.next();
  }

  const authRes = await auth0.middleware(request);

  // Authentication routes — let the Auth0 middleware handle it.
  if (request.nextUrl.pathname.startsWith("/auth")) {
    return authRes;
  }

  // Homepage is public so the login button is reachable.
  if (
    request.nextUrl.pathname === "/" ||
    request.nextUrl.pathname === "/register" ||
    request.nextUrl.pathname === "/events" ||
    request.nextUrl.pathname.startsWith("/events/")
  ) {
    return authRes;
  }

// or, if we later have more of different paths
//   const publicPaths = ["/", "/about"];
//   if (publicPaths.includes(request.nextUrl.pathname)) return authRes; 

  const { origin } = new URL(request.url);
  const session = await auth0.getSession(request);

  // User does not have a session — redirect to login.
  if (!session) {
    if (request.nextUrl.pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }
    return NextResponse.redirect(`${origin}/auth/login`);
  }
  return authRes;
}

export const config = {
  matcher: [
    /*
     * Match all request paths except for the ones starting with:
     * - _next/static (static files)
     * - _next/image, images (image optimization files)
     * - favicon.ico, sitemap.xml, robots.txt (metadata files)
     */
    "/((?!_next/static|_next/image|images|favicon.ico|sitemap.xml|robots.txt).*)",
  ],
};