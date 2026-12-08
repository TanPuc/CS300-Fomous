import type {
  DateWindow,
  EventLifecycle,
  EventSortOption,
} from "@/lib/events/types";
import { InvalidQueryError } from "@/server/error";

export interface EventFilterQuery {
  keyword?: string;
  lifecycle?: EventLifecycle;
  tags?: string[];
  club?: string;
  drlOnly?: boolean;
  dateWindow?: DateWindow;
  startsAfter?: Date;
  startsBefore?: Date;
  sort: EventSortOption;
  page: number;
  limit: number;
}

const VALID_LIFECYCLES = new Set<string>([
  "all",
  "upcoming",
  "happening",
  "happening_now",
  "past",
  "archived",
]);

const VALID_DATE_WINDOWS = new Set<string>(["all", "week", "month"]);
const VALID_SORTS = new Set<string>(["soonest", "latest", "title"]);

function parseLifecycle(raw: string | null): EventLifecycle | undefined {
  if (!raw) return undefined;
  const value = raw.trim().toLowerCase();
  if (!value || value === "all") return undefined;
  if (!VALID_LIFECYCLES.has(value)) {
    throw new InvalidQueryError(`Unsupported lifecycle filter: ${raw}`);
  }
  if (value === "happening") return "happening_now";
  if (value === "past") return "archived";
  return value as EventLifecycle;
}

function parseDateWindow(raw: string | null): DateWindow {
  if (!raw) return "all";
  const value = raw.trim().toLowerCase();
  if (!VALID_DATE_WINDOWS.has(value)) {
    throw new InvalidQueryError(`Unsupported dateWindow filter: ${raw}`);
  }
  return value as DateWindow;
}

function parseSort(raw: string | null): EventSortOption {
  if (!raw) return "soonest";
  const value = raw.trim().toLowerCase();
  if (!VALID_SORTS.has(value)) {
    throw new InvalidQueryError(`Unsupported sort option: ${raw}`);
  }
  return value as EventSortOption;
}

function parsePositiveInt(
  raw: string | null,
  fallback: number,
  name: string,
  max?: number,
): number {
  if (!raw) return fallback;
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < 1) {
    throw new InvalidQueryError(`${name} must be a positive integer`);
  }
  return max !== undefined ? Math.min(parsed, max) : parsed;
}

function parseIsoDate(raw: string | null, name: string): Date | undefined {
  if (!raw) return undefined;
  const parsed = new Date(raw);
  if (Number.isNaN(parsed.getTime())) {
    throw new InvalidQueryError(`${name} must be a valid ISO-8601 timestamp`);
  }
  return parsed;
}

function parseBooleanFlag(raw: string | null): boolean {
  if (!raw) return false;
  const value = raw.trim().toLowerCase();
  return value === "true" || value === "1";
}

export function parseEventFilters(searchParams: URLSearchParams): EventFilterQuery {
  const rawKeyword = (
    searchParams.get("q") ??
    searchParams.get("keyword") ??
    ""
  ).trim();
  const keyword = rawKeyword.length > 0 ? rawKeyword : undefined;

  const lifecycle = parseLifecycle(
    searchParams.get("lifecycle") ?? searchParams.get("status"),
  );

  const rawTags = [
    ...searchParams.getAll("tags"),
    ...searchParams.getAll("tag"),
  ]
    .join(",")
    .split(",")
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0 && tag !== "all");
  const tags = rawTags.length > 0 ? Array.from(new Set(rawTags)) : undefined;

  const rawClub = (
    searchParams.get("club") ??
    searchParams.get("clubId") ??
    ""
  ).trim();
  const club = rawClub && rawClub.toLowerCase() !== "all" ? rawClub : undefined;

  const drlOnly = parseBooleanFlag(
    searchParams.get("drlOnly") ?? searchParams.get("drl"),
  );

  const dateWindow = parseDateWindow(searchParams.get("dateWindow"));
  const startsAfter = parseIsoDate(searchParams.get("startsAfter"), "startsAfter");
  const startsBefore = parseIsoDate(
    searchParams.get("startsBefore"),
    "startsBefore",
  );

  if (startsAfter && startsBefore && startsAfter > startsBefore) {
    throw new InvalidQueryError("startsAfter must be earlier than startsBefore");
  }

  const sort = parseSort(searchParams.get("sort"));
  const page = parsePositiveInt(searchParams.get("page"), 1, "page");
  const limit = parsePositiveInt(searchParams.get("limit"), 20, "limit", 100);

  return {
    keyword,
    lifecycle,
    tags,
    club,
    drlOnly,
    dateWindow,
    startsAfter,
    startsBefore,
    sort,
    page,
    limit,
  };
}
