import type { DrlSubcategoryCode } from "./drl";
import type { EventAuditAction, UserRole } from "@/database/schema";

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
  startAt: string | null;
  endAt: string | null;
  registrationDeadline: string | null;
  locationName: string | null;
  locationAddress: string | null;
  meetingUrl: string | null;
  registrationUrl: string | null;
  publicationStatus: EventPublicationStatus;
  lifecycle: EventLifecycle;
  format: EventFormat;
  hasDrl: boolean;
  capacity?: number | null;
  drlPoints?: number | null;
  drlCategory?: DrlSubcategoryCode | null;
  deletionReason?: string | null;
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
    fieldErrors?: Record<string, string>;
  };
}

export interface ManagedClubOption {
  id: string;
  name: string;
  slug: string;
  status: "pending" | "verified" | "suspended";
  statusReason?: string | null;
  logoUrl: string | null;
}

export interface OrganizerEventDto extends EventSummaryDto {
  clubId: string | null;
  registeredCount: number;
  syncedCalendarCount: number;
  canHardDelete: boolean;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface EventAuditNoticeDto {
  id: string;
  eventId: string | null;
  clubId: string | null;
  actorRole: UserRole;
  actorNameSnapshot: string;
  eventTitleSnapshot: string;
  action: EventAuditAction;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface OrganizerEventDetailDto extends OrganizerEventDto {
  publishedAt: string | null;
  cancelledAt: string | null;
  updatedByName: string | null;
  createdByName: string | null;
  resources: EventResourceDto[];
  auditLogs: EventAuditNoticeDto[];
}

export interface EventRegistrantDto {
  registrationId: string;
  userId: string;
  fullName: string;
  email: string;
  studentId: string | null;
  faculty: string | null;
  registeredAt: string;
  calendarSyncStatus: "pending" | "synced" | "failed" | "removed" | null;
}

export interface EventConflictPayload {
  latestEvent: OrganizerEventDetailDto;
  updatedByName: string | null;
  updatedAt: string;
}
