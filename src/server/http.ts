import { NextRequest, NextResponse } from "next/server";

export function getCorsHeaders(request?: NextRequest): Record<string, string> {
  const configuredOrigin = process.env.CORS_ALLOWED_ORIGIN?.trim();
  if (!configuredOrigin) {
    return {};
  }

  const requestOrigin = request?.headers.get("origin");
  const allowOrigin =
    configuredOrigin === "*"
      ? "*"
      : requestOrigin === configuredOrigin
        ? configuredOrigin
        : configuredOrigin;

  return {
    "Access-Control-Allow-Origin": allowOrigin,
    "Access-Control-Allow-Methods": "GET, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    Vary: "Origin",
  };
}

export function jsonOk<T>(
  body: T,
  status = 200,
  request?: NextRequest,
): NextResponse<T> {
  return NextResponse.json(body, {
    status,
    headers: getCorsHeaders(request),
  });
}

export function jsonError(
  status: number,
  code: string,
  message: string,
  request?: NextRequest,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    {
      status,
      headers: getCorsHeaders(request),
    },
  );
}

export function handleOptions(request: NextRequest) {
  return new NextResponse(null, {
    status: 204,
    headers: getCorsHeaders(request),
  });
}

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
} as const;

export function privateJsonOk<T>(body: T, status = 200): NextResponse<T> {
  return NextResponse.json(body, {
    status,
    headers: PRIVATE_NO_STORE_HEADERS,
  });
}

export function privateJsonError(
  status: number,
  code: string,
  message: string,
) {
  return NextResponse.json(
    {
      error: {
        code,
        message,
      },
    },
    {
      status,
      headers: PRIVATE_NO_STORE_HEADERS,
    },
  );
}
