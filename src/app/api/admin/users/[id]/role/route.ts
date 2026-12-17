import type { NextRequest } from "next/server";
import { handleAdminUserPatch } from "@/server/admin-users";

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const { id } = await params;
  return handleAdminUserPatch(request, id, "role-only");
}
