import { NextResponse } from "next/server";
import { privateJsonError } from "@/server/http";
import {
  ClubConflictError,
  ClubNotFoundError,
  ClubPermissionError,
  ClubStateError,
  ClubValidationError,
} from "./clubManagementService";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
} as const;

export function mapClubManagementError(
  error: unknown,
  routeLabel: string,
): NextResponse {
  if (error instanceof ClubValidationError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
          fieldErrors: error.fieldErrors,
        },
      },
      { status: 400, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  if (error instanceof ClubPermissionError) {
    return privateJsonError(403, error.code, error.message);
  }

  if (error instanceof ClubNotFoundError) {
    return privateJsonError(404, error.code, error.message);
  }

  if (error instanceof ClubConflictError || error instanceof ClubStateError) {
    return privateJsonError(409, error.code, error.message);
  }

  console.error(`[${routeLabel}] Unexpected error:`, error);
  return privateJsonError(
    500,
    "INTERNAL_SERVER_ERROR",
    "An unexpected error occurred while processing the club request.",
  );
}
