import type {
  ApiErrorResponse,
  DateWindow,
  EventDetailResponse,
  EventFiltersResponse,
  EventLifecycle,
  EventSortOption,
  EventsListResponse,
} from "@/lib/events/types";
import type { CalendarEvent, CalendarView } from "@/lib/events/calendar";

const API_BASE_URL = (process.env.NEXT_PUBLIC_API_BASE_URL ?? "").replace(
  /\/+$/,
  "",
);

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ApiClientError";
    this.status = status;
    this.code = code;
  }
}

export interface FetchEventsParams {
  keyword?: string;
  lifecycle?: EventLifecycle | "all";
  tag?: string;
  club?: string;
  drlOnly?: boolean;
  dateWindow?: DateWindow;
  sort?: EventSortOption;
  page?: number;
  limit?: number;
}

async function requestJson<T>(
  path: string,
  signal?: AbortSignal,
): Promise<T> {
  const response = await fetch(`${API_BASE_URL}${path}`, {
    method: "GET",
    headers: {
      Accept: "application/json",
    },
    signal,
  });

  let payload: unknown = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    const errPayload = payload as Partial<ApiErrorResponse> | null;
    const code = errPayload?.error?.code ?? "REQUEST_FAILED";
    const message =
      errPayload?.error?.message ??
      `Request failed with status ${response.status}.`;
    throw new ApiClientError(response.status, code, message);
  }

  return payload as T;
}

export function fetchEvents(
  params: FetchEventsParams,
  signal?: AbortSignal,
): Promise<EventsListResponse> {
  const searchParams = new URLSearchParams();

  if (params.keyword?.trim()) {
    searchParams.set("keyword", params.keyword.trim());
  }
  if (params.lifecycle && params.lifecycle !== "all") {
    searchParams.set("lifecycle", params.lifecycle);
  }
  if (params.tag && params.tag !== "all") {
    searchParams.set("tag", params.tag);
  }
  if (params.club && params.club !== "all") {
    searchParams.set("club", params.club);
  }
  if (params.drlOnly) {
    searchParams.set("drlOnly", "true");
  }
  if (params.dateWindow && params.dateWindow !== "all") {
    searchParams.set("dateWindow", params.dateWindow);
  }
  if (params.sort) {
    searchParams.set("sort", params.sort);
  }
  if (params.page && params.page > 1) {
    searchParams.set("page", String(params.page));
  }
  if (params.limit) {
    searchParams.set("limit", String(params.limit));
  }

  const query = searchParams.toString();
  const path = query ? `/api/events?${query}` : "/api/events";
  return requestJson<EventsListResponse>(path, signal);
}

export function fetchEventFilters(
  signal?: AbortSignal,
): Promise<EventFiltersResponse> {
  return requestJson<EventFiltersResponse>("/api/events/filters", signal);
}

export function fetchCalendar(date: string, view: CalendarView, signal: AbortSignal) {
  return requestJson<{ data: CalendarEvent[] }>(
    "/api/events/calendar?" + new URLSearchParams({ date, view }), signal,
  );
}

export function fetchEventDetail(
  idOrSlug: string,
  signal?: AbortSignal,
): Promise<EventDetailResponse> {
  return requestJson<EventDetailResponse>(
    `/api/events/${encodeURIComponent(idOrSlug)}`,
    signal,
  );
}
