export type EventLifecycle = "upcoming" | "happening_now" | "archived";
export type EventPublicationStatus = "draft" | "published" | "cancelled";
export type EventFormat = "Online" | "Offline" | "Hybrid";
export type EventSortOption = "soonest" | "latest" | "title";
export type DateWindow = "all" | "week" | "month";

export type EventResourceType =
  | "recap"
  | "slides"
  | "photos"
  | "video"
  | "link"
  | "other";

export interface EventTagDto {
  id: string;
  name: string;
  slug: string;
  color: string | null;
}

export interface EventClubDto {
  id: string;
  name: string;
  slug: string;
  logoUrl: string | null;
  description: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
}

export interface EventResourceDto {
  id: string;
  resourceType: EventResourceType;
  title: string;
  url: string;
  description: string | null;
  sortOrder: number;
}

export interface EventSummaryDto {
  id: string;
  slug: string;
  title: string;
  description: string | null;
  bannerUrl: string | null;
  startAt: string;
  endAt: string;
  registrationDeadline: string | null;
  locationName: string | null;
  locationAddress: string | null;
  meetingUrl: string | null;
  registrationUrl: string | null;
  publicationStatus: EventPublicationStatus;
  lifecycle: EventLifecycle;
  format: EventFormat;
  hasDrl: boolean;
  category: string;
  club: EventClubDto | null;
  tags: EventTagDto[];
}

export interface EventDetailDto extends EventSummaryDto {
  publishedAt: string | null;
  cancelledAt: string | null;
  createdAt: string;
  updatedAt: string;
  resources: EventResourceDto[];
  relatedEvents: EventSummaryDto[];
}

export interface PaginationMeta {
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface EventsListResponse {
  data: EventSummaryDto[];
  meta: PaginationMeta;
}

export interface EventDetailResponse {
  data: EventDetailDto;
}

export interface EventFiltersResponse {
  data: {
    tags: EventTagDto[];
    clubs: Array<Pick<EventClubDto, "id" | "name" | "slug" | "logoUrl">>;
  };
}

export interface EventConflictsResponse {
  data: EventSummaryDto[];
  meta: {
    total: number;
  };
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
  };
}
