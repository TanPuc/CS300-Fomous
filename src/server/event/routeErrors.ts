import { NextResponse } from "next/server";
import { EventNotFoundError } from "@/server/error";
import { privateJsonError } from "@/server/http";
import {
  ConcurrentEditError,
  EventPermissionError,
  EventStateError,
  EventValidationError,
} from "./eventManagementService";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
} as const;

export function mapEventManagementError(
  error: unknown,
  routeLabel: string,
): NextResponse {
  if (error instanceof EventValidationError) {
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

  if (error instanceof EventStateError) {
    return privateJsonError(400, error.code, error.message);
  }

  if (error instanceof EventPermissionError) {
    return privateJsonError(403, error.code, error.message);
  }

  if (error instanceof EventNotFoundError) {
    return privateJsonError(404, error.code, error.message);
  }

  if (error instanceof ConcurrentEditError) {
    return NextResponse.json(
      {
        error: {
          code: error.code,
          message: error.message,
        },
        conflict: error.payload,
      },
      { status: 409, headers: PRIVATE_NO_STORE_HEADERS },
    );
  }

  console.error(`[${routeLabel}] Unexpected error:`, error);
  return privateJsonError(
    500,
    "INTERNAL_SERVER_ERROR",
    "An unexpected error occurred while processing the event request.",
  );
}
