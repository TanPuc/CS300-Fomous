import { NextRequest, NextResponse } from "next/server";
import { auth0 } from "./lib/auth0";
import { loginHref } from "./lib/rbac";

export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Public assets and Vercel's managed analytics endpoints.
  if (
    pathname === "/bn2-1.jpg" ||
    pathname.startsWith("/fonts/") ||
    pathname.startsWith("/fomous-icons/") ||
    pathname.startsWith("/_vercel/insights/")
  ) {
    return NextResponse.next();
  }

  // Public read-only event and club API endpoints (always return JSON, never HTML redirects).
  if (
    (pathname === "/api/events" ||
      pathname.startsWith("/api/events/") ||
      pathname === "/api/clubs" ||
      pathname.startsWith("/api/clubs/")) &&
    (request.method === "GET" || request.method === "OPTIONS")
  ) {
    return NextResponse.next();
  }

  // The avatar handler reads and validates the session in Node without rolling it on image requests.
  if (pathname === "/api/profile/avatar" && request.method === "GET") {
    return NextResponse.next();
  }

  // Localhost-only email digest trigger (invoked by `pnpm digest:run`).
  if (pathname === "/api/cron/email-digest" && request.method === "GET") {
    return NextResponse.next();
  }

  // Guard /auth/profile in Node (src/app/auth/profile/route.ts) against PostgreSQL status and revocation.
  if (pathname === "/auth/profile") {
    return NextResponse.next();
  }

  const authRes = await auth0.middleware(request);

  // Authentication routes — let the Auth0 middleware handle it.
  if (pathname === "/auth" || pathname.startsWith("/auth/")) {
    return authRes;
  }

  // Public pages.
  if (
    pathname === "/" ||
    pathname === "/register" ||
    pathname === "/account-suspended" ||
    pathname === "/session-expired" ||
    pathname === "/calendar" ||
    pathname === "/subscriptions" ||
    pathname === "/clubs" ||
    pathname.startsWith("/clubs/") ||
    pathname === "/events" ||
    pathname.startsWith("/events/")
  ) {
    return authRes;
  }

  const session = await auth0.getSession(request);

  if (!session) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json(
        {
          error: {
            code: "UNAUTHORIZED",
            message: "Authentication required.",
          },
        },
        { status: 401 },
      );
    }

    const { origin, search } = request.nextUrl;
    const returnTo = pathname.startsWith("//") ? "/events" : pathname + search;
    return NextResponse.redirect(new URL(loginHref(returnTo), origin));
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
