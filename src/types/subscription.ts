import type { EventSummaryDto } from "@/lib/events/types";

export interface ClubDirectoryItemDto {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  socialUrl: string | null;
  contactEmail: string | null;
  verifiedAt: string | null;
  subscriberCount: number;
  memberCount: number;
  upcomingEventCount: number;
  totalEventCount: number;
  isSubscribed: boolean;
  notifyEmail: boolean;
}

export interface ClubProfileDto extends ClubDirectoryItemDto {
  happeningNowEventCount: number;
  pastEventCount: number;
}

export interface ClubProfilePageData {
  club: ClubProfileDto;
  upcomingEvents: EventSummaryDto[];
  happeningNowEvents: EventSummaryDto[];
  pastEvents: EventSummaryDto[];
}

export interface TagDirectoryItemDto {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  color: string | null;
  eventCount: number;
  followerCount: number;
  isFollowed: boolean;
  notifyEmail: boolean;
}

export interface ClubSubscriptionRecordDto {
  clubId: string;
  notifyEmail: boolean;
  subscribedAt: string;
}

export interface TagSubscriptionRecordDto {
  tagId: string;
  notifyEmail: boolean;
  subscribedAt: string;
}

export interface SubscriptionStateDto {
  clubs: ClubSubscriptionRecordDto[];
  tags: TagSubscriptionRecordDto[];
}

export interface ClubDirectoryResponse {
  data: ClubDirectoryItemDto[];
  meta: {
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    categories: string[];
  };
}
