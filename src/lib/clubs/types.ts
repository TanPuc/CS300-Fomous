import type {
  ClubAnnouncementAudience,
  ClubAuditAction,
  ClubMembershipRole,
  ClubStatus,
  NotificationType,
  UserRole,
} from "@/database/schema";

export interface EmailDispatchSummaryDto {
  recipientCount: number;
  sentCount: number;
  loggedCount: number;
  failedCount: number;
}

export interface ClubOrganizerSummaryDto {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  platformRole: UserRole;
  isActive: boolean;
}

export interface AdminClubDto {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  feedSource: string | null;
  status: ClubStatus;
  statusReason: string | null;
  verifiedAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  organizerCount: number;
  subscriberCount: number;
  eventCount: number;
  organizers: ClubOrganizerSummaryDto[];
}

export interface OrganizerClubDto {
  id: string;
  name: string;
  slug: string;
  category: string | null;
  description: string | null;
  logoUrl: string | null;
  websiteUrl: string | null;
  contactEmail: string | null;
  feedSource: string | null;
  status: ClubStatus;
  statusReason: string | null;
  verifiedAt: string | null;
  suspendedAt: string | null;
  createdAt: string;
  updatedAt: string;
  memberCount: number;
  organizerCount: number;
  subscriberCount: number;
  publishedEventCount: number;
  organizers: ClubOrganizerSummaryDto[];
}

export interface ClubMemberDto {
  membershipId: string;
  clubId: string;
  userId: string;
  clubRole: ClubMembershipRole;
  memberTitle: string | null;
  notes: string | null;
  grantedAt: string;
  fullName: string;
  email: string;
  studentId: string | null;
  faculty: string | null;
  platformRole: UserRole;
  isActive: boolean;
}

export interface ClubCandidateUserDto {
  id: string;
  fullName: string;
  email: string;
  studentId: string | null;
  faculty: string | null;
  platformRole: UserRole;
  existingClubRole: ClubMembershipRole | null;
}

export interface ClubAuditLogDto {
  id: string;
  clubId: string | null;
  clubNameSnapshot: string;
  actorId: string | null;
  actorRole: UserRole;
  actorNameSnapshot: string;
  actorEmailSnapshot: string;
  targetUserId: string | null;
  targetNameSnapshot: string | null;
  targetEmailSnapshot: string | null;
  action: ClubAuditAction;
  reason: string | null;
  metadata: Record<string, unknown> | null;
  createdAt: string;
}

export interface ClubAnnouncementDto {
  id: string;
  clubId: string;
  eventId: string | null;
  eventTitle: string | null;
  senderNameSnapshot: string;
  subject: string;
  message: string;
  audience: ClubAnnouncementAudience[];
  recipientCount: number;
  emailsSent: number;
  emailsLogged: number;
  emailsFailed: number;
  createdAt: string;
}

export interface NotificationItemDto {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  href: string | null;
  clubId: string | null;
  eventId: string | null;
  readAt: string | null;
  createdAt: string;
}
