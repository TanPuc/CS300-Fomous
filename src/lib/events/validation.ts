import type { EventResourceType } from "@/database/schema";
import { isDrlSubcategoryCode, validateDrlSelection, type DrlSubcategoryCode } from "./drl";
import type { EventFormat } from "./types";

export const BANNER_MAX_BYTES = 5 * 1024 * 1024;
export const PHOTO_MAX_BYTES = 5 * 1024 * 1024;
export const LOGO_MAX_BYTES = 2 * 1024 * 1024;
export const PDF_MAX_BYTES = 10 * 1024 * 1024;

export const IMAGE_ALLOWED_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
] as const;

export const PDF_ALLOWED_MIME_TYPES = ["application/pdf"] as const;

const INTERNAL_MEDIA_URL_REGEX =
  /^\/api\/media\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type MediaUploadPurpose =
  | "event_banner"
  | "event_photo"
  | "event_slide"
  | "event_document"
  | "club_logo";

export function isValidHttpsUrl(value: string): boolean {
  const trimmed = value.trim();
  if (!trimmed || /\s/.test(trimmed)) return false;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function isValidInternalMediaUrl(value: string): boolean {
  return INTERNAL_MEDIA_URL_REGEX.test(value.trim());
}

export function extractInternalMediaAssetId(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!isValidInternalMediaUrl(trimmed)) return null;
  return trimmed.slice("/api/media/".length);
}

export function isValidBannerUrl(value: string): boolean {
  return isValidInternalMediaUrl(value) || isValidHttpsUrl(value);
}

export function isValidResourceUrl(value: string): boolean {
  return isValidInternalMediaUrl(value) || isValidHttpsUrl(value);
}

export function validateMediaFileMeta(params: {
  purpose: MediaUploadPurpose;
  mimeType: string;
  sizeBytes: number;
}): { valid: true } | { valid: false; message: string } {
  const { purpose, mimeType, sizeBytes } = params;
  if (!Number.isFinite(sizeBytes) || sizeBytes <= 0) {
    return { valid: false, message: "Selected file is empty." };
  }

  if (
    purpose === "event_banner" ||
    purpose === "event_photo" ||
    purpose === "club_logo"
  ) {
    if (!(IMAGE_ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType)) {
      return {
        valid: false,
        message: "Unsupported image format. Choose a JPEG, PNG, or WebP file.",
      };
    }
    const maxBytes =
      purpose === "club_logo"
        ? LOGO_MAX_BYTES
        : purpose === "event_banner"
          ? BANNER_MAX_BYTES
          : PHOTO_MAX_BYTES;
    if (sizeBytes > maxBytes) {
      return {
        valid: false,
        message:
          purpose === "club_logo"
            ? "Logo file is too large. Maximum allowed size is 2 MiB."
            : "Image file is too large. Maximum allowed size is 5 MiB.",
      };
    }
    return { valid: true };
  }

  if (!(PDF_ALLOWED_MIME_TYPES as readonly string[]).includes(mimeType)) {
    return {
      valid: false,
      message: "Unsupported document format. Choose a PDF file.",
    };
  }
  if (sizeBytes > PDF_MAX_BYTES) {
    return {
      valid: false,
      message: "PDF file exceeds the 10 MiB upload limit.",
    };
  }
  return { valid: true };
}

export function slugifyEventTitle(title: string): string {
  const normalized = title
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80)
    .replace(/-+$/g, "");

  return normalized || "event";
}

export interface EventFormInputPayload {
  title?: string;
  description?: string | null;
  bannerUrl?: string | null;
  clubId?: string | null;
  format?: EventFormat;
  startAt?: string;
  endAt?: string;
  registrationDeadline?: string | null;
  locationName?: string | null;
  locationAddress?: string | null;
  meetingUrl?: string | null;
  registrationUrl?: string | null;
  capacity?: number | string | null;
  hasDrl?: boolean;
  drlCategory?: string | null;
  drlPoints?: number | string | null;
  tagIds?: string[];
  mode?: "draft" | "publish";
}

export interface ValidatedEventPayload {
  title: string;
  description: string | null;
  bannerUrl: string | null;
  clubId: string | null;
  format: EventFormat;
  startAt: Date;
  endAt: Date;
  registrationDeadline: Date | null;
  locationName: string | null;
  locationAddress: string | null;
  meetingUrl: string | null;
  registrationUrl: string | null;
  capacity: number | null;
  hasDrl: boolean;
  drlCategory: DrlSubcategoryCode | null;
  drlPoints: number | null;
  tagIds: string[];
}

export function validateEventFormPayload(
  input: EventFormInputPayload,
  options: {
    mode: "draft" | "publish";
    requireClub: boolean;
    now?: Date;
    skipFutureStartCheck?: boolean;
  },
):
  | { valid: true; errors: Record<string, never>; normalized: ValidatedEventPayload }
  | { valid: false; errors: Record<string, string>; normalized: null } {
  const errors: Record<string, string> = {};
  const now = options.now ?? new Date();

  const title = (input.title ?? "").trim();
  if (!title) {
    errors.title = "Event title is required.";
  } else if (title.length > 180) {
    errors.title = "Event title must be 180 characters or fewer.";
  }

  const clubId = input.clubId?.trim() || null;
  if ((options.requireClub || options.mode === "publish") && !clubId) {
    errors.clubId = "Select an organizing club.";
  }

  const description = input.description?.trim() || null;
  if (options.mode === "publish" && !description) {
    errors.description = "Description is required before publishing.";
  } else if (description && description.length > 10_000) {
    errors.description = "Description must be 10,000 characters or fewer.";
  }

  const bannerUrl = input.bannerUrl?.trim() || null;
  if (bannerUrl && !isValidBannerUrl(bannerUrl)) {
    errors.bannerUrl =
      "Banner must be an uploaded image or a valid https:// image URL.";
  }

  const startRaw = (input.startAt ?? "").trim();
  const endRaw = (input.endAt ?? "").trim();
  const startAt = startRaw ? new Date(startRaw) : new Date(NaN);
  const endAt = endRaw ? new Date(endRaw) : new Date(NaN);

  if (!startRaw || Number.isNaN(startAt.getTime())) {
    errors.startAt = "Enter a valid start date and time.";
  }
  if (!endRaw || Number.isNaN(endAt.getTime())) {
    errors.endAt = "Enter a valid end date and time.";
  }
  if (
    !errors.startAt &&
    !errors.endAt &&
    endAt.getTime() <= startAt.getTime()
  ) {
    errors.endAt = "End time must be after the start time.";
  }
  if (
    options.mode === "publish" &&
    !options.skipFutureStartCheck &&
    !errors.startAt &&
    startAt.getTime() <= now.getTime()
  ) {
    errors.startAt = "Start time must be in the future to publish this event.";
  }

  const deadlineRaw = input.registrationDeadline?.trim() || "";
  let registrationDeadline: Date | null = null;
  if (deadlineRaw) {
    const parsedDeadline = new Date(deadlineRaw);
    if (Number.isNaN(parsedDeadline.getTime())) {
      errors.registrationDeadline = "Enter a valid registration deadline.";
    } else if (!errors.startAt && parsedDeadline.getTime() > startAt.getTime()) {
      errors.registrationDeadline =
        "Deadline must be on or before the event starts.";
    } else {
      registrationDeadline = parsedDeadline;
    }
  }

  const format: EventFormat =
    input.format === "Online" || input.format === "Hybrid"
      ? input.format
      : "Offline";

  const locationName = input.locationName?.trim() || null;
  const locationAddress = input.locationAddress?.trim() || null;
  const meetingUrl = input.meetingUrl?.trim() || null;
  const registrationUrl = input.registrationUrl?.trim() || null;

  if (meetingUrl && !isValidHttpsUrl(meetingUrl)) {
    errors.meetingUrl =
      "Enter a valid https:// meeting URL (e.g., https://meet.google.com/...).";
  }

  if (registrationUrl && !isValidHttpsUrl(registrationUrl)) {
    errors.registrationUrl =
      "Enter a valid https:// registration URL (e.g., https://forms.gle/...).";
  }

  if (options.mode === "publish") {
    if ((format === "Offline" || format === "Hybrid") && !locationName) {
      errors.locationName = "Venue name is required for offline or hybrid events.";
    }
    if ((format === "Online" || format === "Hybrid") && !meetingUrl) {
      errors.meetingUrl = "Meeting link is required for online or hybrid events.";
    }
  }

  let capacity: number | null = null;
  if (
    input.capacity !== undefined &&
    input.capacity !== null &&
    String(input.capacity).trim() !== ""
  ) {
    const parsedCap = Number(input.capacity);
    if (!Number.isInteger(parsedCap) || parsedCap < 1 || parsedCap > 100_000) {
      errors.capacity = "Capacity must be a whole number between 1 and 100,000.";
    } else {
      capacity = parsedCap;
    }
  }

  const hasDrl = Boolean(input.hasDrl);
  let drlCategory: DrlSubcategoryCode | null = null;
  let drlPoints: number | null = null;

  if (hasDrl) {
    const rawCat = input.drlCategory?.trim() || null;
    const rawPts =
      input.drlPoints !== undefined &&
      input.drlPoints !== null &&
      String(input.drlPoints).trim() !== ""
        ? Number(input.drlPoints)
        : null;

    const drlCheck = validateDrlSelection(rawCat, rawPts);
    if (!drlCheck.valid) {
      if (!rawCat || !isDrlSubcategoryCode(rawCat)) {
        errors.drlCategory = drlCheck.error!;
      } else {
        errors.drlPoints = drlCheck.error!;
      }
    } else {
      drlCategory = rawCat as DrlSubcategoryCode;
      drlPoints = rawPts;
    }
  }

  const tagIds = Array.from(
    new Set((input.tagIds ?? []).map((t) => t.trim()).filter(Boolean)),
  );

  if (options.mode === "publish" && tagIds.length === 0 && !hasDrl) {
    errors.tagIds = "Select at least one tag before publishing.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: {},
    normalized: {
      title,
      description,
      bannerUrl,
      clubId,
      format,
      startAt,
      endAt,
      registrationDeadline,
      locationName: format === "Online" ? null : locationName,
      locationAddress: format === "Online" ? null : locationAddress,
      meetingUrl: format === "Offline" ? null : meetingUrl,
      registrationUrl,
      capacity,
      hasDrl,
      drlCategory,
      drlPoints,
      tagIds,
    },
  };
}

const VALID_RESOURCE_TYPES: EventResourceType[] = [
  "recap",
  "slides",
  "photos",
  "video",
  "link",
  "other",
];

export function validateEventResourceInput(input: {
  resourceType?: string;
  title?: string;
  url?: string;
  description?: string | null;
}):
  | {
      valid: true;
      normalized: {
        resourceType: EventResourceType;
        title: string;
        url: string;
        description: string | null;
      };
    }
  | { valid: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const resourceType = (input.resourceType ?? "").trim() as EventResourceType;
  if (!VALID_RESOURCE_TYPES.includes(resourceType)) {
    errors.resourceType = "Choose a valid resource type.";
  }

  const title = (input.title ?? "").trim();
  if (!title) {
    errors.title = "Resource title is required.";
  } else if (title.length > 200) {
    errors.title = "Resource title must be 200 characters or fewer.";
  }

  const url = (input.url ?? "").trim();
  if (!url || !isValidResourceUrl(url)) {
    errors.url = "Enter a valid https:// URL or upload a file.";
  }

  const description = input.description?.trim() || null;
  if (description && description.length > 500) {
    errors.description = "Description must be 500 characters or fewer.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    normalized: { resourceType, title, url, description },
  };
}

export function escapeCsvCell(value: string | null | undefined): string {
  const raw = value ?? "";
  const formulaSafe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  if (/[",\n\r]/.test(formulaSafe)) {
    return `"${formulaSafe.replace(/"/g, '""')}"`;
  }
  return formulaSafe;
}
