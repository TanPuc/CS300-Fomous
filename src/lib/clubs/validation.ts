import type { ClubAnnouncementAudience } from "@/database/schema";
import { isValidBannerUrl, isValidHttpsUrl } from "@/lib/events/validation";

export const CLUB_CATEGORIES = [
  "Academic",
  "Arts & Design",
  "Career",
  "Community",
  "Culture",
  "Sports",
  "Technology",
  "Volunteering",
  "Other",
] as const;

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const SLUG_RE = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export function slugifyClubName(name: string): string {
  const normalized = name
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 72)
    .replace(/-+$/g, "");

  return normalized || "club";
}

export interface ClubFormInputPayload {
  name?: string;
  slug?: string | null;
  category?: string | null;
  description?: string | null;
  logoUrl?: string | null;
  websiteUrl?: string | null;
  contactEmail?: string | null;
  feedSource?: string | null;
}

export interface ValidatedClubPayload {
  name: string;
  slug: string | null;
  category: string | null;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  feedSource: string | null;
}

export function validateClubInput(
  input: ClubFormInputPayload,
  options: { requireSlug?: boolean } = {},
):
  | { valid: true; errors: Record<string, never>; normalized: ValidatedClubPayload }
  | { valid: false; errors: Record<string, string>; normalized: null } {
  const errors: Record<string, string> = {};

  const name = (input.name ?? "").trim();
  if (!name) {
    errors.name = "Club name is required.";
  } else if (name.length < 2 || name.length > 120) {
    errors.name = "Club name must be between 2 and 120 characters.";
  }

  const rawSlug = input.slug?.trim().toLowerCase() || null;
  if (options.requireSlug && !rawSlug) {
    errors.slug = "Club URL slug is required.";
  } else if (rawSlug && (!SLUG_RE.test(rawSlug) || rawSlug.length > 80)) {
    errors.slug =
      "Slug may contain only lowercase letters, numbers, and hyphens.";
  }

  const category = input.category?.trim() || null;
  if (category && category.length > 60) {
    errors.category = "Category must be 60 characters or fewer.";
  }

  const description = input.description?.trim() || null;
  if (description && description.length > 2000) {
    errors.description = "Description must be 2000 characters or fewer.";
  }

  const logoUrl = input.logoUrl?.trim() || null;
  if (logoUrl && !isValidBannerUrl(logoUrl)) {
    errors.logoUrl = "Enter a valid https:// URL or upload a logo image.";
  }

  const websiteUrl = input.websiteUrl?.trim() || null;
  if (websiteUrl && !isValidHttpsUrl(websiteUrl)) {
    errors.websiteUrl = "Website URL must start with https://.";
  }

  const contactEmail = input.contactEmail?.trim().toLowerCase() || null;
  if (contactEmail && (!EMAIL_RE.test(contactEmail) || contactEmail.length > 200)) {
    errors.contactEmail = "Enter a valid contact email address.";
  }

  const feedSource = input.feedSource?.trim() || null;
  if (feedSource && !isValidHttpsUrl(feedSource)) {
    errors.feedSource = "Social / feed URL must start with https://.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors, normalized: null };
  }

  return {
    valid: true,
    errors: {},
    normalized: {
      name,
      slug: rawSlug,
      category,
      description,
      logoUrl,
      websiteUrl,
      contactEmail,
      feedSource,
    },
  };
}

export function validateModerationReason(
  raw: string | null | undefined,
  required: boolean,
):
  | { valid: true; reason: string | null }
  | { valid: false; message: string } {
  const trimmed = raw?.trim() || null;
  if (required && !trimmed) {
    return {
      valid: false,
      message: "A moderation reason is required.",
    };
  }
  if (trimmed && trimmed.length > 500) {
    return {
      valid: false,
      message: "Reason must be 500 characters or fewer.",
    };
  }
  return { valid: true, reason: trimmed };
}

export function validateClubMemberInput(input: {
  memberTitle?: string | null;
  notes?: string | null;
}):
  | {
      valid: true;
      normalized: { memberTitle: string | null; notes: string | null };
    }
  | { valid: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};
  const memberTitle = input.memberTitle?.trim() || null;
  const notes = input.notes?.trim() || null;

  if (memberTitle && memberTitle.length > 100) {
    errors.memberTitle = "Member title must be 100 characters or fewer.";
  }
  if (notes && notes.length > 300) {
    errors.notes = "Notes must be 300 characters or fewer.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }
  return { valid: true, normalized: { memberTitle, notes } };
}

const VALID_AUDIENCES: ClubAnnouncementAudience[] = [
  "members",
  "subscribers",
  "registrants",
];

export function validateAnnouncementInput(input: {
  subject?: string;
  message?: string;
  audiences?: string[];
  eventId?: string | null;
}):
  | {
      valid: true;
      normalized: {
        subject: string;
        message: string;
        audiences: ClubAnnouncementAudience[];
        eventId: string | null;
      };
    }
  | { valid: false; errors: Record<string, string> } {
  const errors: Record<string, string> = {};

  const subject = (input.subject ?? "").trim();
  if (!subject) {
    errors.subject = "Notification subject is required.";
  } else if (subject.length > 160) {
    errors.subject = "Subject must be 160 characters or fewer.";
  }

  const message = (input.message ?? "").trim();
  if (!message) {
    errors.message = "Notification message is required.";
  } else if (message.length > 2000) {
    errors.message = "Message must be 2000 characters or fewer.";
  }

  const rawAudiences = Array.isArray(input.audiences) ? input.audiences : [];
  const audiences = Array.from(
    new Set(
      rawAudiences.filter((a): a is ClubAnnouncementAudience =>
        (VALID_AUDIENCES as readonly string[]).includes(a),
      ),
    ),
  );
  if (audiences.length === 0) {
    errors.audiences = "Select at least one recipient group.";
  }

  const eventId = input.eventId?.trim() || null;
  if (audiences.includes("registrants") && !eventId) {
    errors.eventId = "Select an event to notify its registered students.";
  }

  if (Object.keys(errors).length > 0) {
    return { valid: false, errors };
  }

  return {
    valid: true,
    normalized: { subject, message, audiences, eventId },
  };
}
