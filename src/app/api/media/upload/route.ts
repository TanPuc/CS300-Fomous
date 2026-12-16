import type { NextRequest } from "next/server";
import sharp from "sharp";
import { createMediaAsset, findEventById } from "@/database";
import {
  validateMediaFileMeta,
  type MediaUploadPurpose,
} from "@/lib/events/validation";
import { requireApiRole } from "@/server/authorization";
import { EventManagementService } from "@/server/event/eventManagementService";
import { isUuid } from "@/server/event/eventService";
import { mapEventManagementError } from "@/server/event/routeErrors";
import { privateJsonError, privateJsonOk } from "@/server/http";

const VALID_PURPOSES: MediaUploadPurpose[] = [
  "event_banner",
  "event_photo",
  "event_slide",
  "event_document",
  "club_logo",
];

function sanitizeFilename(name: string): string {
  const cleaned = name
    .trim()
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .slice(0, 120);
  return cleaned || "upload";
}

export async function POST(request: NextRequest) {
  const auth = await requireApiRole("club_organizer", request);
  if (auth.response) return auth.response;

  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return privateJsonError(400, "INVALID_FORM_DATA", "Expected multipart form data.");
  }

  const rawPurpose = String(formData.get("purpose") ?? "event_banner").trim();
  if (!VALID_PURPOSES.includes(rawPurpose as MediaUploadPurpose)) {
    return privateJsonError(400, "INVALID_PURPOSE", "Unsupported upload purpose.");
  }
  const purpose = rawPurpose as MediaUploadPurpose;

  const rawEventId = formData.get("eventId");
  let eventId: string | null = null;
  if (typeof rawEventId === "string" && rawEventId.trim()) {
    if (!isUuid(rawEventId.trim())) {
      return privateJsonError(400, "INVALID_EVENT_ID", "Invalid event identifier.");
    }
    eventId = rawEventId.trim();
    try {
      const event = await findEventById(eventId);
      if (!event) {
        return privateJsonError(404, "EVENT_NOT_FOUND", "Target event not found.");
      }
      await EventManagementService.assertCanManageEvent(auth.context.user, event);
    } catch (error) {
      return mapEventManagementError(error, "POST /api/media/upload");
    }
  }

  const file = formData.get("file");
  if (!(file instanceof File) || file.size <= 0) {
    return privateJsonError(400, "MISSING_FILE", "Choose a file to upload.");
  }

  const metaCheck = validateMediaFileMeta({
    purpose,
    mimeType: file.type,
    sizeBytes: file.size,
  });
  if (!metaCheck.valid) {
    return privateJsonError(400, "INVALID_FILE", metaCheck.message);
  }

  const rawBuffer = Buffer.from(await file.arrayBuffer());
  let finalBuffer: Buffer;
  let finalMimeType = file.type;
  let width: number | null = null;
  let height: number | null = null;
  let originalFilename = sanitizeFilename(file.name);

  if (
    purpose === "event_banner" ||
    purpose === "event_photo" ||
    purpose === "club_logo"
  ) {
    try {
      const image = sharp(rawBuffer, { limitInputPixels: 25_000_000 });
      const metadata = await image.metadata();
      if (
        !metadata.format ||
        !["jpeg", "png", "webp"].includes(metadata.format)
      ) {
        return privateJsonError(
          400,
          "INVALID_IMAGE",
          "The uploaded file is not a valid JPEG, PNG, or WebP image.",
        );
      }

      const maxWidth =
        purpose === "club_logo" ? 512 : purpose === "event_banner" ? 1600 : 1920;
      const maxHeight =
        purpose === "club_logo" ? 512 : purpose === "event_banner" ? 500 : 1920;

      const processed = await image
        .autoOrient()
        .resize(maxWidth, maxHeight, {
          fit: purpose === "event_photo" ? "inside" : "cover",
          withoutEnlargement: true,
        })
        .webp({ quality: 84 })
        .toBuffer({ resolveWithObject: true });

      finalBuffer = processed.data;
      finalMimeType = "image/webp";
      width = processed.info.width;
      height = processed.info.height;
      originalFilename = originalFilename.replace(/\.[^.]+$/, "") + ".webp";
    } catch {
      return privateJsonError(
        400,
        "INVALID_IMAGE",
        "This image could not be processed. Try another JPEG, PNG, or WebP file.",
      );
    }
  } else {
    if (rawBuffer.subarray(0, 5).toString("ascii") !== "%PDF-") {
      return privateJsonError(
        400,
        "INVALID_PDF",
        "The uploaded file is not a valid PDF document.",
      );
    }
    finalBuffer = rawBuffer;
    finalMimeType = "application/pdf";
  }

  try {
    const asset = await createMediaAsset({
      purpose,
      eventId,
      uploadedBy: auth.context.user.id,
      originalFilename,
      mimeType: finalMimeType,
      sizeBytes: finalBuffer.byteLength,
      width,
      height,
      data: finalBuffer,
    });

    return privateJsonOk(
      {
        data: {
          id: asset.id,
          url: `/api/media/${asset.id}`,
          purpose: asset.purpose,
          originalFilename: asset.originalFilename,
          mimeType: asset.mimeType,
          sizeBytes: asset.sizeBytes,
          width: asset.width,
          height: asset.height,
        },
      },
      201,
    );
  } catch (error) {
    console.error("[POST /api/media/upload] Failed:", error);
    return privateJsonError(
      500,
      "UPLOAD_FAILED",
      "Unable to save the uploaded media file right now.",
    );
  }
}
