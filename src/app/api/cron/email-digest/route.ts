import type { NextRequest } from "next/server";
import { privateJsonError, privateJsonOk } from "@/server/http";
import { closeDb } from "@/server/db";
import { runEmailDigest } from "@/server/notifications/digestService";

/** Localhost-only manual trigger for the event digest. */
export async function GET(request: NextRequest) {
  const sp = request.nextUrl.searchParams;
  const dateRaw = sp.get("date");
  const force = sp.get("force") === "1" || sp.get("force") === "true";

  let now: Date | undefined;
  if (dateRaw) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(dateRaw)) {
      return privateJsonError(
        400,
        "INVALID_DATE",
        "Use YYYY-MM-DD for the date parameter.",
      );
    }
    now = new Date(`${dateRaw}T00:00:00+07:00`);
    if (Number.isNaN(now.getTime())) {
      return privateJsonError(
        400,
        "INVALID_DATE",
        "Use a valid YYYY-MM-DD date.",
      );
    }
  }

  try {
    const result = await runEmailDigest({ now, force });
    return privateJsonOk({ data: result }, 200);
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return privateJsonError(500, "DIGEST_FAILED", message);
  } finally {
    await closeDb();
  }
}
