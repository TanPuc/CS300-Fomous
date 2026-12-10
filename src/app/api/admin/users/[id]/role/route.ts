import { updateUser } from "@/database/repositories/users";
import { requireApiRole } from "@/server/authorization";
import { jsonError, jsonOk } from "@/server/http";

const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const access = await requireApiRole("platform_admin");
  if (access.response) return access.response;

  const { id } = await params;
  if (!uuid.test(id)) return jsonError(400, "INVALID_USER_ID", "Provide a valid user ID.");

  const payload: unknown = await request.json().catch(() => null);
  if (
    !payload ||
    typeof payload !== "object" ||
    Object.keys(payload).length !== 1 ||
    !("role" in payload) ||
    (payload.role !== "student" && payload.role !== "club_organizer")
  ) {
    return jsonError(400, "INVALID_ROLE", "Choose student or club_organizer.");
  }
  if (id.toLowerCase() === access.context.user.id) {
    return jsonError(400, "SELF_DEMOTION", "You cannot demote your own account.");
  }

  const user = await updateUser(id, { role: payload.role });
  if (!user) return jsonError(404, "USER_NOT_FOUND", "User not found.");
  return jsonOk(user);
}
