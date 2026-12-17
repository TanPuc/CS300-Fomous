import { NextResponse } from "next/server";
import { privateJsonError } from "@/server/http";
import {
  FeedNotFoundError,
  FeedStateError,
  FeedValidationError,
} from "./feedReviewService";

const PRIVATE_NO_STORE_HEADERS = {
  "Cache-Control": "private, no-store",
  Pragma: "no-cache",
} as const;

export function mapFeedRouteError(error: unknown, context: string) {
  if (error instanceof FeedNotFoundError) {
    return privateJsonError(404, error.code, error.message);
  }
  if (error instanceof FeedValidationError) {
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
  if (error instanceof FeedStateError) {
    const status =
      error.code === "CHECKPOINT_NOT_FOUND" || error.code === "RUN_NOT_FOUND"
        ? 404
        : error.code === "PYTHON_UNAVAILABLE"
          ? 503
          : 409;
    return privateJsonError(status, error.code, error.message);
  }
  console.error(`[${context}] unexpected error:`, error);
  return privateJsonError(
    500,
    "INTERNAL_ERROR",
    "An unexpected server error occurred.",
  );
}
