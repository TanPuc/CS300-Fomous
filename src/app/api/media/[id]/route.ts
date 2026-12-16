import type { NextRequest } from "next/server";
import { findClubMembership, findEventById, findMediaAssetById } from "@/database";
import { getAuthContext } from "@/lib/current-user";
import { isUuid } from "@/server/event/eventService";
import { privateJsonError } from "@/server/http";

export async function GET(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  if (!isUuid(id)) {
    return privateJsonError(400, "INVALID_MEDIA_ID", "Invalid media identifier.");
  }

  const asset = await findMediaAssetById(id);
  if (!asset) {
    return privateJsonError(404, "MEDIA_NOT_FOUND", "Media asset not found.");
  }

  let isPublic = false;
  let linkedClubId: string | null = null;

  if (asset.eventId) {
    const event = await findEventById(asset.eventId);
    if (event) {
      linkedClubId = event.clubId;
      if (
        event.publicationStatus === "published" ||
        event.publicationStatus === "cancelled"
      ) {
        isPublic = true;
      }
    }
  }

  if (!isPublic) {
    const viewer = await getAuthContext(request);
    if (viewer.status !== "active") {
      return privateJsonError(401, "UNAUTHORIZED", "Authentication required.");
    }
    const isAdmin = viewer.user.role === "platform_admin";
    const isUploader = asset.uploadedBy === viewer.user.id;
    let isClubOrganizer = false;
    if (!isAdmin && !isUploader && linkedClubId && viewer.user.role === "club_organizer") {
      isClubOrganizer = Boolean(await findClubMembership(linkedClubId, viewer.user.id));
    }
    if (!isAdmin && !isUploader && !isClubOrganizer) {
      return privateJsonError(403, "FORBIDDEN", "You do not have access to this media.");
    }
  }

  const safeFilename = asset.originalFilename.replace(/[^a-zA-Z0-9._-]/g, "-");
  return new Response(new Uint8Array(asset.data), {
    status: 200,
    headers: {
      "Content-Type": asset.mimeType,
      "Content-Disposition": `inline; filename="${safeFilename}"`,
      "X-Content-Type-Options": "nosniff",
      "Cache-Control": isPublic
        ? "public, max-age=3600, immutable"
        : "private, no-store",
    },
  });
}
