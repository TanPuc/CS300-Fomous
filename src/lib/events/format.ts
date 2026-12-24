import type { EventLifecycle, EventSummaryDto } from "./types";

export const EVENT_TIMEZONE = "Asia/Ho_Chi_Minh";

const shortDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: EVENT_TIMEZONE,
  weekday: "short",
  day: "2-digit",
  month: "short",
});

const fullDateFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: EVENT_TIMEZONE,
  weekday: "short",
  day: "2-digit",
  month: "short",
  year: "numeric",
});

const timeFormatter = new Intl.DateTimeFormat("en-GB", {
  timeZone: EVENT_TIMEZONE,
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

const dayKeyFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: EVENT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

function parseDate(iso: string | null): Date {
  return new Date(iso ?? "");
}

export function formatEventDateLabel(iso: string | null): string {
  const date = parseDate(iso);
  if (Number.isNaN(date.getTime())) return "Date TBA";
  return shortDateFormatter.format(date).replace(",", "");
}

export function formatEventDateFull(iso: string | null): string {
  const date = parseDate(iso);
  if (Number.isNaN(date.getTime())) return "Date TBA";
  return fullDateFormatter.format(date).replace(",", "");
}

export function formatEventTimeRange(
  startIso: string | null,
  endIso: string | null,
): string {
  const start = parseDate(startIso);
  const end = parseDate(endIso);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) {
    return "Time TBA";
  }

  const startTime = timeFormatter.format(start);
  const endTime = timeFormatter.format(end);

  if (dayKeyFormatter.format(start) === dayKeyFormatter.format(end)) {
    return `${startTime}–${endTime}`;
  }

  return `${startTime} – ${formatEventDateLabel(endIso)} ${endTime}`;
}

export function formatEventDateTimeFull(iso: string): string {
  const date = parseDate(iso);
  if (Number.isNaN(date.getTime())) return "TBA";
  return `${formatEventDateFull(iso)} · ${timeFormatter.format(date)} (GMT+7)`;
}

const vnInputPartsFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: EVENT_TIMEZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
});

export function formatIsoToVietnamLocalInput(
  iso: string | null | undefined,
): string {
  if (!iso) return "";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "";
  const parts = vnInputPartsFormatter.formatToParts(date);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((p) => p.type === type)?.value ?? "";
  const hour = get("hour") === "24" ? "00" : get("hour");
  return `${get("year")}-${get("month")}-${get("day")}T${hour}:${get("minute")}`;
}

export function parseVietnamLocalInputToIso(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) return "";
  if (/([zZ]|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    const parsed = new Date(trimmed);
    return Number.isNaN(parsed.getTime()) ? "" : parsed.toISOString();
  }
  const parsed = new Date(`${trimmed}:00+07:00`);
  if (!Number.isNaN(parsed.getTime())) {
    return parsed.toISOString();
  }
  const fallback = new Date(`${trimmed}+07:00`);
  return Number.isNaN(fallback.getTime()) ? "" : fallback.toISOString();
}

export function formatLocationSummary(
  event: Pick<EventSummaryDto, "locationName" | "meetingUrl">,
): string {
  if (event.locationName) return event.locationName;
  if (event.meetingUrl) return "Online · Meeting link";
  return "Location TBA";
}

export function getLifecycleLabel(lifecycle: EventLifecycle): string {
  switch (lifecycle) {
    case "upcoming":
      return "Upcoming";
    case "happening_now":
      return "Happening Now";
    case "archived":
      return "Past";
  }
}

export function getLifecycleTone(
  lifecycle: EventLifecycle,
): "upcoming" | "happening" | "past" {
  switch (lifecycle) {
    case "upcoming":
      return "upcoming";
    case "happening_now":
      return "happening";
    case "archived":
      return "past";
  }
}

export function getClubInitials(name: string): string {
  const parts = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "FC";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function isRegistrationDeadlinePassed(
  registrationDeadline: string | null,
  now: Date = new Date(),
): boolean {
  if (!registrationDeadline) return false;
  const deadline = new Date(registrationDeadline);
  return !Number.isNaN(deadline.getTime()) && now > deadline;
}

export function isRegistrationOpen(
  event: Pick<
    EventSummaryDto,
    "registrationUrl" | "registrationDeadline" | "publicationStatus" | "lifecycle"
  >,
  now: Date = new Date(),
): boolean {
  if (!event.registrationUrl) return false;
  if (event.publicationStatus !== "published") return false;
  if (event.lifecycle === "archived") return false;
  if (isRegistrationDeadlinePassed(event.registrationDeadline, now)) {
    return false;
  }
  return true;
}

function toGoogleCalendarTimestamp(iso: string | null): string {
  const date = parseDate(iso);
  if (Number.isNaN(date.getTime())) return "";
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

export function buildGoogleCalendarUrl(
  event: Pick<
    EventSummaryDto,
    | "title"
    | "description"
    | "startAt"
    | "endAt"
    | "locationName"
    | "locationAddress"
    | "meetingUrl"
  >,
): string | null {
  const start = toGoogleCalendarTimestamp(event.startAt);
  const end = toGoogleCalendarTimestamp(event.endAt);
  if (!start || !end) return null;
  const locationParts = [
    event.locationName,
    event.locationAddress,
    event.meetingUrl,
  ].filter(Boolean);

  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: event.title,
    dates: `${start}/${end}`,
  });

  if (event.description) {
    params.set("details", event.description);
  }
  if (locationParts.length > 0) {
    params.set("location", locationParts.join(" · "));
  }

  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
