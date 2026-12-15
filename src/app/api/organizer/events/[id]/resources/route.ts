import type { NextRequest } from "next/server";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  try {
    const data = await EventManagementService.listEventResourcesForManager(
      auth.context.user,
      id,
    );
    return privateJsonOk({ data }, 200);
  } catch (error) {
    return mapEventManagementError(
      error,
      "GET /api/organizer/events/[id]/resources",
    );
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
  }

  let body: {
    resourceType?: string;
    title?: string;
    url?: string;
    description?: string | null;
  };
  try {
    body = (await request.json()) as typeof body;
  } catch {
    return privateJsonError(400, "INVALID_JSON", "Invalid JSON payload.");
  }

  try {
    const created = await EventManagementService.addManagedEventResource(
      auth.context.user,
      id,
      body,
    );
    return privateJsonOk({ data: created }, 201);
  } catch (error) {
    return mapEventManagementError(
      error,
      "POST /api/organizer/events/[id]/resources",
    );
  }
}
