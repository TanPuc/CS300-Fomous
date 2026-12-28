import type {
  FeedQueueBucketFilter,
  FeedQueueSortKey,
} from "@/database/repositories/feed-extracted-events";
import type { FeedReviewStatus, FeedRunStatus } from "@/database/schema";
import type { FeedRunType } from "@/database/schema/feed-fetch-runs";
import type { DrlSubcategoryCode } from "@/lib/events/drl";
import type { EventTagDto, ManagedClubOption, PaginationMeta } from "@/lib/events/types";

export const FEED_SOURCE_SITES = [
  { key: "fbb", label: "Faculty of Biology & Biotechnology (FBB)", baseUrl: "https://fbb.hcmus.edu.vn", enabled: true },
  { key: "hcmus_main", label: "HCMUS Main Portal (Student News)", baseUrl: "https://hcmus.edu.vn", enabled: true },
  { key: "fetel", label: "Faculty of Electronics & Telecommunications (FETEL)", baseUrl: "https://fetel.hcmus.edu.vn", enabled: true },
  { key: "mst", label: "Faculty of Materials Science & Technology (MST)", baseUrl: "https://mst.hcmus.edu.vn", enabled: true },
  { key: "math", label: "Faculty of Mathematics & Computer Science (MATH)", baseUrl: "https://math.hcmus.edu.vn", enabled: true },
  { key: "phys", label: "Faculty of Physics & Engineering Physics (PHYS)", baseUrl: "https://phys.hcmus.edu.vn", enabled: true },
  { key: "environment", label: "Faculty of Environment", baseUrl: "https://environment.hcmus.edu.vn", enabled: true },
  { key: "fis", label: "Faculty of Interdisciplinary Science (FIS)", baseUrl: "https://fis.hcmus.edu.vn", enabled: true },
  { key: "geology", label: "Faculty of Geology", baseUrl: "https://geology.hcmus.edu.vn", enabled: true },
] as const;

export type FeedSourceSiteKey = (typeof FEED_SOURCE_SITES)[number]["key"];

export type FeedReadinessCode =
  | "missing_title"
  | "missing_start"
  | "missing_end"
  | "end_before_start"
  | "deadline_after_start"
  | "invalid_banner_url"
  | "invalid_meeting_url"
  | "invalid_registration_url"
  | "invalid_capacity"
  | "invalid_drl"
  | "non_event";

export interface FeedReadinessIssue {
  code: FeedReadinessCode;
  field: string;
  message: string;
}

export interface FeedReadinessResult {
  isReady: boolean;
  issues: FeedReadinessIssue[];
  fieldErrors: Record<string, string>;
}

export interface FeedRawPostDto {
  url: string;
  sourceSite: string;
  title: string | null;
  publishedRaw: string | null;
  publishedAt: string | null;
  bodyText: string | null;
  bodyHtml: string | null;
  imageUrls: string[];
  outboundLinks: string[];
  sourceNote: string | null;
  tags: string[];
  sitemapLastmod: string | null;
  contentHash: string | null;
  fetchedAt: string;
}

export interface FeedQueueItemDto {
  id: string;
  postUrl: string;
  sourceSite: string;
  isEvent: boolean;
  eventType: string | null;
  llmReason: string | null;
  title: string | null;
  rawTitle: string | null;
  bannerUrl: string | null;
  startAt: string | null;
  endAt: string | null;
  registrationDeadline: string | null;
  locationName: string | null;
  clubId: string | null;
  extractedTags: string[];
  imageCount: number;
  linkCount: number;
  reviewStatus: FeedReviewStatus;
  reviewNote: string | null;
  publishedEventId: string | null;
  editedAt: string | null;
  reviewedAt: string | null;
  createdAt: string;
  publishedAt: string | null;
  readiness: FeedReadinessResult;
}

export interface FeedQueueCountsDto {
  pending: number;
  needsAttention: number;
  approved: number;
  rejected: number;
  nonEvents: number;
}

export interface FeedQueueResponse {
  data: FeedQueueItemDto[];
  counts: FeedQueueCountsDto;
  meta: PaginationMeta;
}

export interface FeedDuplicateHintDto {
  id: string;
  slug: string;
  title: string;
  startAt: string | null;
  publicationStatus: "draft" | "published" | "cancelled";
}

export interface FeedReviewEditableDraft {
  isEvent: boolean;
  eventType: string | null;
  title: string;
  description: string;
  bannerUrl: string;
  startAt: string;
  endAt: string;
  registrationDeadline: string;
  locationName: string;
  locationAddress: string;
  meetingUrl: string;
  registrationUrl: string;
  clubId: string;
  tagIds: string[];
  capacity: string;
  drlCategory: DrlSubcategoryCode | "";
  drlPoints: string;
}

export interface FeedReviewDetailDto {
  id: string;
  postUrl: string;
  contentHash: string;
  promptVersion: string;
  isEvent: boolean;
  llmReason: string | null;
  eventType: string | null;
  title: string | null;
  description: string | null;
  bannerUrl: string | null;
  startAt: string | null;
  endAt: string | null;
  registrationDeadline: string | null;
  locationName: string | null;
  locationAddress: string | null;
  meetingUrl: string | null;
  registrationUrl: string | null;
  extractedTags: string[];
  clubId: string | null;
  tagIds: string[];
  suggestedTagIds: string[];
  capacity: number | null;
  drlPoints: number | null;
  drlCategory: DrlSubcategoryCode | null;
  reviewStatus: FeedReviewStatus;
  reviewedBy: string | null;
  reviewedAt: string | null;
  reviewNote: string | null;
  publishedEventId: string | null;
  publishedEventSlug: string | null;
  publishedEventStatus: "draft" | "published" | "cancelled" | null;
  editedBy: string | null;
  editedAt: string | null;
  createdAt: string;
  updatedAt: string;
  rawPost: FeedRawPostDto;
  readiness: FeedReadinessResult;
  duplicates: FeedDuplicateHintDto[];
  neighbors: {
    prevId: string | null;
    nextId: string | null;
    index: number;
    total: number;
  };
  clubs: ManagedClubOption[];
  tags: EventTagDto[];
}

export interface FeedReviewEditPayload {
  isEvent?: boolean;
  eventType?: string | null;
  title?: string | null;
  description?: string | null;
  bannerUrl?: string | null;
  startAt?: string | null;
  endAt?: string | null;
  registrationDeadline?: string | null;
  locationName?: string | null;
  locationAddress?: string | null;
  meetingUrl?: string | null;
  registrationUrl?: string | null;
  clubId?: string | null;
  tagIds?: string[];
  capacity?: number | string | null;
  drlPoints?: number | string | null;
  drlCategory?: string | null;
}

export interface FeedFetchRunDto {
  id: string;
  clubId: string | null;
  sourceSite: string | null;
  runType: FeedRunType;
  triggeredBy: string | null;
  status: FeedRunStatus;
  startedAt: string;
  finishedAt: string | null;
  itemsFetched: number;
  eventsExtracted: number;
  errorMessage: string | null;
  summary: Record<string, unknown> | null;
}

export interface FeedCheckpointDto {
  id: string;
  fetchTime: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface FeedFetchErrorDto {
  id: string;
  runId: string | null;
  url: string;
  sourceSite: string;
  error: string;
  attemptedAt: string;
}

export type { FeedQueueBucketFilter, FeedQueueSortKey };
