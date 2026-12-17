import {
  isDrlSubcategoryCode,
  validateDrlSelection,
} from "@/lib/events/drl";
import { slugifyEventTitle, isValidBannerUrl, isValidHttpsUrl } from "@/lib/events/validation";
import type {
  EventClubDto,
  EventDetailDto,
  EventFormat,
  EventLifecycle,
  EventSummaryDto,
  EventTagDto,
  ManagedClubOption,
} from "@/lib/events/types";
import type {
  FeedReadinessIssue,
  FeedReadinessResult,
  FeedReviewEditableDraft,
  FeedReviewEditPayload,
} from "./types";

function parseDateOrNull(value: string | null | undefined): Date | null {
  if (!value || !value.trim()) return null;
  const d = new Date(value.trim());
  return Number.isNaN(d.getTime()) ? null : d;
}

export function evaluateFeedReadiness(input: {
  isEvent: boolean;
  title?: string | null;
  bannerUrl?: string | null;
  startAt?: string | Date | null;
  endAt?: string | Date | null;
  registrationDeadline?: string | Date | null;
  meetingUrl?: string | null;
  registrationUrl?: string | null;
  capacity?: number | string | null;
  drlCategory?: string | null;
  drlPoints?: number | string | null;
}): FeedReadinessResult {
  const issues: FeedReadinessIssue[] = [];
  const fieldErrors: Record<string, string> = {};

  const pushIssue = (
    code: FeedReadinessIssue["code"],
    field: string,
    message: string,
  ) => {
    issues.push({ code, field, message });
    if (!fieldErrors[field]) {
      fieldErrors[field] = message;
    }
  };

  if (!input.isEvent) {
    pushIssue(
      "non_event",
      "isEvent",
      "Classified as non-event. Promote to event before approving.",
    );
  }

  const title = (input.title ?? "").trim();
  if (!title) {
    pushIssue("missing_title", "title", "Event title is required.");
  } else if (title.length > 180) {
    pushIssue(
      "missing_title",
      "title",
      "Event title must be 180 characters or fewer.",
    );
  }

  const startDate =
    input.startAt instanceof Date
      ? input.startAt
      : parseDateOrNull(input.startAt);
  const endDate =
    input.endAt instanceof Date ? input.endAt : parseDateOrNull(input.endAt);
  const deadlineDate =
    input.registrationDeadline instanceof Date
      ? input.registrationDeadline
      : parseDateOrNull(input.registrationDeadline);

  if (!startDate || Number.isNaN(startDate.getTime())) {
    pushIssue("missing_start", "startAt", "Start date and time is required.");
  }

  if (!endDate || Number.isNaN(endDate.getTime())) {
    pushIssue("missing_end", "endAt", "End date and time is required.");
  }

  if (
    startDate &&
    endDate &&
    !Number.isNaN(startDate.getTime()) &&
    !Number.isNaN(endDate.getTime()) &&
    endDate.getTime() <= startDate.getTime()
  ) {
    pushIssue(
      "end_before_start",
      "endAt",
      "End time must be after the start time.",
    );
  }

  if (
    input.registrationDeadline &&
    String(input.registrationDeadline).trim() !== "" &&
    (!deadlineDate || Number.isNaN(deadlineDate.getTime()))
  ) {
    pushIssue(
      "deadline_after_start",
      "registrationDeadline",
      "Registration deadline is not a valid date.",
    );
  } else if (
    startDate &&
    deadlineDate &&
    !Number.isNaN(startDate.getTime()) &&
    !Number.isNaN(deadlineDate.getTime()) &&
    deadlineDate.getTime() > startDate.getTime()
  ) {
    pushIssue(
      "deadline_after_start",
      "registrationDeadline",
      "Registration deadline must be on or before start time.",
    );
  }

  const bannerUrl = (input.bannerUrl ?? "").trim();
  if (bannerUrl && !isValidBannerUrl(bannerUrl)) {
    pushIssue(
      "invalid_banner_url",
      "bannerUrl",
      "Banner URL must be an uploaded media asset or a valid https:// URL.",
    );
  }

  const meetingUrl = (input.meetingUrl ?? "").trim();
  if (meetingUrl && !isValidHttpsUrl(meetingUrl)) {
    pushIssue(
      "invalid_meeting_url",
      "meetingUrl",
      "Meeting link must be a valid https:// URL.",
    );
  }

  const registrationUrl = (input.registrationUrl ?? "").trim();
  if (registrationUrl && !isValidHttpsUrl(registrationUrl)) {
    pushIssue(
      "invalid_registration_url",
      "registrationUrl",
      "Registration link must be a valid https:// URL.",
    );
  }

  if (
    input.capacity !== undefined &&
    input.capacity !== null &&
    String(input.capacity).trim() !== ""
  ) {
    const cap = Number(input.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 100_000) {
      pushIssue(
        "invalid_capacity",
        "capacity",
        "Capacity must be a whole number between 1 and 100,000.",
      );
    }
  }

  const rawCat = input.drlCategory?.trim() || null;
  const rawPts =
    input.drlPoints !== undefined &&
    input.drlPoints !== null &&
    String(input.drlPoints).trim() !== ""
      ? Number(input.drlPoints)
      : null;

  if (rawCat || rawPts !== null) {
    const drlCheck = validateDrlSelection(rawCat, rawPts);
    if (!drlCheck.valid) {
      const targetField =
        !rawCat || !isDrlSubcategoryCode(rawCat) ? "drlCategory" : "drlPoints";
      pushIssue(
        "invalid_drl",
        targetField,
        drlCheck.error ?? "Invalid ĐRL configuration.",
      );
    }
  }

  return {
    isReady: issues.length === 0,
    issues,
    fieldErrors,
  };
}

export function derivePreviewFormat(draft: {
  meetingUrl?: string | null;
  locationName?: string | null;
  locationAddress?: string | null;
}): EventFormat {
  const hasMeeting = Boolean(draft.meetingUrl?.trim());
  const hasPhysical = Boolean(
    draft.locationName?.trim() || draft.locationAddress?.trim(),
  );
  if (hasMeeting && hasPhysical) return "Hybrid";
  if (hasMeeting) return "Online";
  return "Offline";
}

export function derivePreviewLifecycle(
  startAtIso: string | null,
  endAtIso: string | null,
): EventLifecycle {
  const now = Date.now();
  const start = startAtIso ? new Date(startAtIso).getTime() : NaN;
  const end = endAtIso ? new Date(endAtIso).getTime() : NaN;
  if (!Number.isFinite(start) || now < start) return "upcoming";
  if (!Number.isFinite(end) || now < end) return "happening_now";
  return "archived";
}

function toPreviewClubDto(club: ManagedClubOption | null): EventClubDto | null {
  if (!club) return null;
  return {
    id: club.id,
    name: club.name,
    slug: club.slug,
    logoUrl: club.logoUrl,
    description: null,
    websiteUrl: null,
    contactEmail: null,
  };
}

export function buildPreviewEventSummary(
  draft: FeedReviewEditableDraft,
  context: {
    id: string;
    clubs: ManagedClubOption[];
    tags: EventTagDto[];
    eventType?: string | null;
  },
): EventSummaryDto {
  const startDate = parseDateOrNull(draft.startAt);
  const endDate = parseDateOrNull(draft.endAt);
  const fallbackStart = new Date(Date.now() + 86_400_000);
  const resolvedStart = startDate ?? fallbackStart;
  const resolvedEnd =
    endDate && endDate.getTime() > resolvedStart.getTime()
      ? endDate
      : new Date(resolvedStart.getTime() + 7_200_000);

  const deadlineDate = parseDateOrNull(draft.registrationDeadline);
  const club =
    draft.clubId && context.clubs.find((c) => c.id === draft.clubId)
      ? toPreviewClubDto(context.clubs.find((c) => c.id === draft.clubId)!)
      : null;

  const selectedTags = context.tags.filter((t) => draft.tagIds.includes(t.id));
  const hasDrl = Boolean(
    draft.drlCategory ||
      draft.drlPoints.trim() ||
      selectedTags.some((t) => t.slug === "drl"),
  );
  const drlPointsNum = draft.drlPoints.trim()
    ? Number(draft.drlPoints.trim())
    : null;
  const capacityNum = draft.capacity.trim() ? Number(draft.capacity.trim()) : null;
  const title = draft.title.trim() || "Untitled extracted event";
  const category =
    selectedTags[0]?.name ??
    (context.eventType
      ? context.eventType.charAt(0).toUpperCase() + context.eventType.slice(1)
      : "Campus Event");

  return {
    id: context.id,
    slug: slugifyEventTitle(title),
    title,
    description: draft.description.trim() || null,
    bannerUrl: draft.bannerUrl.trim() || null,
    startAt: resolvedStart.toISOString(),
    endAt: resolvedEnd.toISOString(),
    registrationDeadline: deadlineDate ? deadlineDate.toISOString() : null,
    locationName: draft.locationName.trim() || null,
    locationAddress: draft.locationAddress.trim() || null,
    meetingUrl: draft.meetingUrl.trim() || null,
    registrationUrl: draft.registrationUrl.trim() || null,
    publicationStatus: "published",
    lifecycle: derivePreviewLifecycle(
      resolvedStart.toISOString(),
      resolvedEnd.toISOString(),
    ),
    format: derivePreviewFormat(draft),
    hasDrl,
    capacity:
      capacityNum && Number.isInteger(capacityNum) && capacityNum > 0
        ? capacityNum
        : null,
    drlPoints:
      drlPointsNum && Number.isInteger(drlPointsNum) && drlPointsNum > 0
        ? drlPointsNum
        : null,
    drlCategory: isDrlSubcategoryCode(draft.drlCategory)
      ? draft.drlCategory
      : null,
    category,
    club,
    tags: selectedTags,
  };
}

export function buildPreviewEventDetail(
  draft: FeedReviewEditableDraft,
  context: {
    id: string;
    clubs: ManagedClubOption[];
    tags: EventTagDto[];
    eventType?: string | null;
    createdAt: string;
    updatedAt: string;
  },
): EventDetailDto {
  const summary = buildPreviewEventSummary(draft, context);
  return {
    ...summary,
    publishedAt: null,
    cancelledAt: null,
    createdAt: context.createdAt,
    updatedAt: context.updatedAt,
    resources: [],
    relatedEvents: [],
  };
}

export function toDatetimeLocalValue(iso: string | null | undefined): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  })
    .formatToParts(date)
    .reduce<Record<string, string>>((acc, p) => {
      acc[p.type] = p.value;
      return acc;
    }, {});
  const hour = parts.hour === "24" ? "00" : parts.hour;
  return `${parts.year}-${parts.month}-${parts.day}T${hour}:${parts.minute}`;
}

export function localInputToIso(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  // Interpret naive datetime-local string as Asia/Ho_Chi_Minh (+07:00)
  const hasOffset = /(?:Z|[+-]\d{2}:\d{2})$/i.test(trimmed);
  const candidate = hasOffset
    ? trimmed
    : trimmed.length === 16
      ? `${trimmed}:00+07:00`
      : `${trimmed}+07:00`;
  const parsed = new Date(candidate);
  return Number.isNaN(parsed.getTime()) ? null : parsed.toISOString();
}

export function sanitizeEditablePayload(
  payload: FeedReviewEditPayload,
): { valid: true; errors: Record<string, never> } | { valid: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  if (payload.title !== undefined && payload.title !== null && payload.title.trim().length > 180) {
    errors.title = "Event title must be 180 characters or fewer.";
  }
  if (payload.description && payload.description.trim().length > 10_000) {
    errors.description = "Description must be 10,000 characters or fewer.";
  }
  if (payload.bannerUrl && payload.bannerUrl.trim() && !isValidBannerUrl(payload.bannerUrl.trim())) {
    errors.bannerUrl = "Banner URL must be an uploaded media asset or a valid https:// URL.";
  }
  if (payload.meetingUrl && payload.meetingUrl.trim() && !isValidHttpsUrl(payload.meetingUrl.trim())) {
    errors.meetingUrl = "Meeting link must be a valid https:// URL.";
  }
  if (payload.registrationUrl && payload.registrationUrl.trim() && !isValidHttpsUrl(payload.registrationUrl.trim())) {
    errors.registrationUrl = "Registration link must be a valid https:// URL.";
  }
  if (
    payload.capacity !== undefined &&
    payload.capacity !== null &&
    String(payload.capacity).trim() !== ""
  ) {
    const cap = Number(payload.capacity);
    if (!Number.isInteger(cap) || cap < 1 || cap > 100_000) {
      errors.capacity = "Capacity must be a whole number between 1 and 100,000.";
    }
  }
  const cat = payload.drlCategory?.trim() || null;
  const pts =
    payload.drlPoints !== undefined &&
    payload.drlPoints !== null &&
    String(payload.drlPoints).trim() !== ""
      ? Number(payload.drlPoints)
      : null;
  if (cat || pts !== null) {
    const drlCheck = validateDrlSelection(cat, pts);
    if (!drlCheck.valid) {
      errors.drlCategory = drlCheck.error ?? "Invalid ĐRL selection.";
    }
  }

  return Object.keys(errors).length > 0
    ? { valid: false, errors }
    : { valid: true, errors: {} };
}
