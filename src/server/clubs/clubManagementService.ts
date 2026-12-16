import "server-only";

import { and, asc, count, eq, ilike, inArray, isNull, or, type SQL } from "drizzle-orm";
import {
  clubAuditLogs,
  clubMemberships,
  clubs,
  countMembersByClubIds,
  countOrganizersByClubIds,
  countSubscribersByClubIds,
  countClubsByStatus,
  createClub,
  createClubAuditLog,
  createClubMembership,
  events,
  findClubById,
  findClubBySlug,
  findClubMembership,
  findClubMembershipById,
  findEventById,
  findUserById,
  hardDeleteClubMembership,
  listClubAnnouncements,
  listClubAuditLogs,
  listClubMembersWithUsers,
  listClubMemberships,
  listClubOrganizersWithUsers,
  listClubs,
  softDeleteClub,
  suspendClub,
  updateClub,
  updateClubMembership,
  updateUserAuthorization,
  users,
  verifyClub,
  type Club,
  type ClubAnnouncement,
  type ClubAnnouncementAudience,
  type ClubAuditAction,
  type ClubAuditLog,
  type ClubStatus,
  type User,
} from "@/database";
import {
  slugifyClubName,
  validateAnnouncementInput,
  validateClubInput,
  validateClubMemberInput,
  validateModerationReason,
  type ClubFormInputPayload,
} from "@/lib/clubs/validation";
import type {
  AdminClubDto,
  ClubAnnouncementDto,
  ClubAuditLogDto,
  ClubCandidateUserDto,
  ClubMemberDto,
  ClubOrganizerSummaryDto,
  EmailDispatchSummaryDto,
  OrganizerClubDto,
} from "@/lib/clubs/types";
import { escapeCsvCell } from "@/lib/events/validation";
import { db } from "@/server/db";
import { isUuid } from "@/server/event/eventService";
import { NotificationService } from "@/server/notifications/notificationService";
import { escapeLike } from "@/database/repositories/types";

export class ClubValidationError extends Error {
  readonly code = "VALIDATION_ERROR";
  readonly fieldErrors: Record<string, string>;

  constructor(message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "ClubValidationError";
    this.fieldErrors = fieldErrors;
  }
}

export class ClubPermissionError extends Error {
  readonly code = "FORBIDDEN";

  constructor(message = "You do not have permission to manage this club.") {
    super(message);
    this.name = "ClubPermissionError";
  }
}

export class ClubNotFoundError extends Error {
  readonly code = "CLUB_NOT_FOUND";

  constructor(message = "The requested club could not be found.") {
    super(message);
    this.name = "ClubNotFoundError";
  }
}

export class ClubConflictError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = code;
    this.code = code;
  }
}

export class ClubStateError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = code;
    this.code = code;
  }
}

export type ManagedClubActor = Pick<User, "id" | "email" | "fullName" | "role">;

async function resolveUniqueClubSlug(
  preferredSlug: string | null,
  name: string,
  excludeClubId?: string,
): Promise<string> {
  if (preferredSlug) {
    const existing = await findClubBySlug(preferredSlug);
    if (existing && existing.id !== excludeClubId) {
      throw new ClubValidationError("This club URL slug is already in use.", {
        slug: "Another active club already uses this slug.",
      });
    }
    return preferredSlug;
  }

  const base = slugifyClubName(name);
  const first = await findClubBySlug(base);
  if (!first || first.id === excludeClubId) return base;

  for (let i = 2; i <= 15; i += 1) {
    const candidate = `${base.slice(0, 68)}-${i}`;
    const clash = await findClubBySlug(candidate);
    if (!clash || clash.id === excludeClubId) return candidate;
  }
  return `${base.slice(0, 64)}-${Math.random().toString(36).slice(2, 7)}`;
}

async function countEventsByClubIds(
  clubIds: string[],
  publishedOnly = false,
): Promise<Map<string, number>> {
  const map = new Map<string, number>();
  if (clubIds.length === 0) return map;

  const conditions: SQL[] = [
    inArray(events.clubId, clubIds),
    isNull(events.deletedAt),
  ];
  if (publishedOnly) {
    conditions.push(eq(events.publicationStatus, "published"));
  }

  const rows = await db
    .select({
      clubId: events.clubId,
      value: count(),
    })
    .from(events)
    .where(and(...conditions))
    .groupBy(events.clubId);

  for (const row of rows) {
    if (row.clubId) map.set(row.clubId, Number(row.value));
  }
  return map;
}

function toOrganizerSummary(row: {
  membershipId: string;
  userId: string;
  fullName: string;
  email: string;
  platformRole: User["role"];
  isActive: boolean;
}): ClubOrganizerSummaryDto {
  return {
    membershipId: row.membershipId,
    userId: row.userId,
    fullName: row.fullName,
    email: row.email,
    platformRole: row.platformRole,
    isActive: row.isActive,
  };
}

function toClubAuditLogDto(row: ClubAuditLog): ClubAuditLogDto {
  return {
    id: row.id,
    clubId: row.clubId,
    clubNameSnapshot: row.clubNameSnapshot,
    actorId: row.actorId,
    actorRole: row.actorRole,
    actorNameSnapshot: row.actorNameSnapshot,
    actorEmailSnapshot: row.actorEmailSnapshot,
    targetUserId: row.targetUserId,
    targetNameSnapshot: row.targetNameSnapshot,
    targetEmailSnapshot: row.targetEmailSnapshot,
    action: row.action,
    reason: row.reason,
    metadata: row.metadata ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function toAnnouncementDto(
  row: ClubAnnouncement,
  eventTitle: string | null,
): ClubAnnouncementDto {
  return {
    id: row.id,
    clubId: row.clubId,
    eventId: row.eventId,
    eventTitle,
    senderNameSnapshot: row.senderNameSnapshot,
    subject: row.subject,
    message: row.message,
    audience: row.audience,
    recipientCount: row.recipientCount,
    emailsSent: row.emailsSent,
    emailsLogged: row.emailsLogged,
    emailsFailed: row.emailsFailed,
    createdAt: row.createdAt.toISOString(),
  };
}

async function hydrateAdminClubs(rows: Club[]): Promise<AdminClubDto[]> {
  if (rows.length === 0) return [];
  const clubIds = rows.map((c) => c.id);
  const [memberCounts, organizerCounts, subCounts, eventCounts, organizerRows] =
    await Promise.all([
      countMembersByClubIds(clubIds, "member"),
      countOrganizersByClubIds(clubIds),
      countSubscribersByClubIds(clubIds),
      countEventsByClubIds(clubIds, false),
      listClubOrganizersWithUsers(clubIds),
    ]);

  const organizersByClub = new Map<string, ClubOrganizerSummaryDto[]>();
  for (const row of organizerRows) {
    const arr = organizersByClub.get(row.clubId) ?? [];
    arr.push(toOrganizerSummary(row));
    organizersByClub.set(row.clubId, arr);
  }

  return rows.map((club) => ({
    id: club.id,
    name: club.name,
    slug: club.slug,
    category: club.category ?? null,
    description: club.description ?? null,
    logoUrl: club.logoUrl ?? null,
    websiteUrl: club.websiteUrl ?? null,
    contactEmail: club.contactEmail ?? null,
    feedSource: club.feedSource ?? null,
    status: club.status,
    statusReason: club.statusReason ?? null,
    verifiedAt: club.verifiedAt ? club.verifiedAt.toISOString() : null,
    suspendedAt: club.suspendedAt ? club.suspendedAt.toISOString() : null,
    createdAt: club.createdAt.toISOString(),
    updatedAt: club.updatedAt.toISOString(),
    memberCount: memberCounts.get(club.id) ?? 0,
    organizerCount: organizerCounts.get(club.id) ?? 0,
    subscriberCount: subCounts.get(club.id) ?? 0,
    eventCount: eventCounts.get(club.id) ?? 0,
    organizers: organizersByClub.get(club.id) ?? [],
  }));
}

async function hydrateOrganizerClubs(rows: Club[]): Promise<OrganizerClubDto[]> {
  if (rows.length === 0) return [];
  const clubIds = rows.map((c) => c.id);
  const [memberCounts, organizerCounts, subCounts, eventCounts, organizerRows] =
    await Promise.all([
      countMembersByClubIds(clubIds, "member"),
      countOrganizersByClubIds(clubIds),
      countSubscribersByClubIds(clubIds),
      countEventsByClubIds(clubIds, true),
      listClubOrganizersWithUsers(clubIds),
    ]);

  const organizersByClub = new Map<string, ClubOrganizerSummaryDto[]>();
  for (const row of organizerRows) {
    const arr = organizersByClub.get(row.clubId) ?? [];
    arr.push(toOrganizerSummary(row));
    organizersByClub.set(row.clubId, arr);
  }

  return rows.map((club) => ({
    id: club.id,
    name: club.name,
    slug: club.slug,
    category: club.category ?? null,
    description: club.description ?? null,
    logoUrl: club.logoUrl ?? null,
    websiteUrl: club.websiteUrl ?? null,
    contactEmail: club.contactEmail ?? null,
    feedSource: club.feedSource ?? null,
    status: club.status,
    statusReason: club.statusReason ?? null,
    verifiedAt: club.verifiedAt ? club.verifiedAt.toISOString() : null,
    suspendedAt: club.suspendedAt ? club.suspendedAt.toISOString() : null,
    createdAt: club.createdAt.toISOString(),
    updatedAt: club.updatedAt.toISOString(),
    memberCount: memberCounts.get(club.id) ?? 0,
    organizerCount: organizerCounts.get(club.id) ?? 0,
    subscriberCount: subCounts.get(club.id) ?? 0,
    publishedEventCount: eventCounts.get(club.id) ?? 0,
    organizers: organizersByClub.get(club.id) ?? [],
  }));
}

async function assertCanManageClubAsOrganizer(
  actor: ManagedClubActor,
  clubId: string,
): Promise<Club> {
  if (!isUuid(clubId)) {
    throw new ClubNotFoundError("Invalid club identifier.");
  }
  const club = await findClubById(clubId);
  if (!club) {
    throw new ClubNotFoundError("The requested club could not be found.");
  }

  if (actor.role === "platform_admin") {
    return club;
  }

  if (actor.role !== "club_organizer") {
    throw new ClubPermissionError();
  }

  const membership = await findClubMembership(club.id, actor.id, "organizer");
  if (!membership) {
    throw new ClubPermissionError(
      "You are not an organizer for the selected club.",
    );
  }

  return club;
}

async function ensureUserEligibleAsOrganizer(params: {
  actorId: string;
  targetUserId: string;
  elevateIfStudent: boolean;
  sessionCreatedAt?: number | null;
}) {
  const user = await findUserById(params.targetUserId);
  if (!user) {
    throw new ClubNotFoundError("Selected user account could not be found.");
  }
  if (!user.isActive) {
    throw new ClubStateError(
      "USER_SUSPENDED",
      "Suspended user accounts cannot be assigned as club organizers.",
    );
  }

  if (user.role === "student") {
    if (!params.elevateIfStudent) {
      throw new ClubStateError(
        "USER_NOT_ORGANIZER",
        "This user currently has the Student role. Enable student promotion or update their role to Organizer first.",
      );
    }

    const promo = await updateUserAuthorization({
      actorId: params.actorId,
      targetUserId: user.id,
      role: "club_organizer",
      reason: "Promoted to Organizer upon club organizer assignment",
      sessionCreatedAt: params.sessionCreatedAt,
    });
    if (!promo.ok) {
      throw new ClubStateError(promo.code, promo.message);
    }
    return { ...user, role: "club_organizer" as const };
  }

  return user;
}

export const ClubManagementService = {
  async listAdminClubs(params: {
    search?: string;
    status?: ClubStatus | "all";
    category?: string;
    page?: number;
    limit?: number;
  } = {}) {
    const [paginated, statusCounts] = await Promise.all([
      listClubs({
        search: params.search?.trim() || undefined,
        status:
          params.status && params.status !== "all" ? params.status : undefined,
        category:
          params.category && params.category !== "all"
            ? params.category
            : undefined,
        page: params.page ?? 1,
        limit: params.limit ?? 12,
        sortBy: "createdAt",
        sortOrder: "desc",
        includeDeleted: false,
      }),
      countClubsByStatus(),
    ]);

    const data = await hydrateAdminClubs(paginated.items);
    return {
      data,
      meta: {
        total: paginated.total,
        page: paginated.page,
        limit: paginated.limit,
        totalPages: paginated.totalPages,
        counts: statusCounts,
      },
    };
  },

  async getAdminClubById(clubId: string): Promise<AdminClubDto> {
    const club = await findClubById(clubId);
    if (!club) throw new ClubNotFoundError();
    const [hydrated] = await hydrateAdminClubs([club]);
    return hydrated;
  },

  async createClubAsAdmin(
    actor: ManagedClubActor,
    input: ClubFormInputPayload & {
      initialStatus?: "verified" | "pending";
      organizerIds?: string[];
      elevateStudentsToOrganizer?: boolean;
      sessionCreatedAt?: number | null;
    },
  ): Promise<AdminClubDto> {
    const check = validateClubInput(input);
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the highlighted club fields.",
        check.errors,
      );
    }

    const { normalized } = check;
    const slug = await resolveUniqueClubSlug(normalized.slug, normalized.name);
    const status = input.initialStatus === "pending" ? "pending" : "verified";

    const created = await createClub({
      name: normalized.name,
      slug,
      category: normalized.category,
      description: normalized.description,
      logoUrl: normalized.logoUrl,
      websiteUrl: normalized.websiteUrl,
      contactEmail: normalized.contactEmail,
      feedSource: normalized.feedSource,
      status,
      verifiedBy: status === "verified" ? actor.id : null,
      verifiedAt: status === "verified" ? new Date() : null,
      createdBy: actor.id,
    });

    const organizerIds = Array.from(
      new Set((input.organizerIds ?? []).filter((id) => isUuid(id))),
    );
    for (const orgId of organizerIds) {
      const targetUser = await ensureUserEligibleAsOrganizer({
        actorId: actor.id,
        targetUserId: orgId,
        elevateIfStudent: Boolean(input.elevateStudentsToOrganizer),
        sessionCreatedAt: input.sessionCreatedAt,
      });
      await createClubMembership({
        clubId: created.id,
        userId: targetUser.id,
        clubRole: "organizer",
        grantedBy: actor.id,
      });
    }

    await createClubAuditLog({
      clubId: created.id,
      clubNameSnapshot: created.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      action: "created",
      metadata: { initialStatus: status, organizerCount: organizerIds.length },
    });

    return this.getAdminClubById(created.id);
  },

  async updateClubAsAdmin(
    actor: ManagedClubActor,
    clubId: string,
    input: ClubFormInputPayload,
  ): Promise<AdminClubDto> {
    const existing = await findClubById(clubId);
    if (!existing) throw new ClubNotFoundError();

    const check = validateClubInput(input);
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the highlighted club fields.",
        check.errors,
      );
    }

    const { normalized } = check;
    const slug = await resolveUniqueClubSlug(
      normalized.slug ?? existing.slug,
      normalized.name,
      existing.id,
    );

    const updated = await updateClub(existing.id, {
      name: normalized.name,
      slug,
      category: normalized.category,
      description: normalized.description,
      logoUrl: normalized.logoUrl,
      websiteUrl: normalized.websiteUrl,
      contactEmail: normalized.contactEmail,
      feedSource: normalized.feedSource,
    });
    if (!updated) throw new ClubNotFoundError();

    await createClubAuditLog({
      clubId: updated.id,
      clubNameSnapshot: updated.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      action: "updated",
    });

    return this.getAdminClubById(updated.id);
  },

  async moderateClubStatus(
    actor: ManagedClubActor,
    clubId: string,
    params: {
      action: "approve" | "reject" | "suspend" | "reactivate";
      reason?: string | null;
    },
  ): Promise<{
    club: AdminClubDto | null;
    emailDelivery: EmailDispatchSummaryDto;
  }> {
    const existing = await findClubById(clubId);
    if (!existing) throw new ClubNotFoundError();

    if (params.action === "approve") {
      if (existing.status !== "pending") {
        throw new ClubStateError(
          "INVALID_CLUB_TRANSITION",
          "Only pending clubs can be approved.",
        );
      }
      const reasonCheck = validateModerationReason(params.reason, false);
      if (!reasonCheck.valid) {
        throw new ClubValidationError(reasonCheck.message, {
          reason: reasonCheck.message,
        });
      }

      const updated = await verifyClub(existing.id, actor.id);
      if (!updated) throw new ClubNotFoundError();

      const emailDelivery =
        await NotificationService.notifyOrganizersOfClubStatusChange({
          club: updated,
          actor: { id: actor.id, fullName: actor.fullName },
          action: "approved",
          reason: reasonCheck.reason,
        });

      await createClubAuditLog({
        clubId: updated.id,
        clubNameSnapshot: updated.name,
        actorId: actor.id,
        actorRole: actor.role,
        actorNameSnapshot: actor.fullName,
        actorEmailSnapshot: actor.email,
        action: "approved",
        reason: reasonCheck.reason,
        metadata: { emailDelivery },
      });

      return {
        club: await this.getAdminClubById(updated.id),
        emailDelivery,
      };
    }

    if (params.action === "reject") {
      if (existing.status !== "pending") {
        throw new ClubStateError(
          "INVALID_CLUB_TRANSITION",
          "Only pending club proposals can be rejected.",
        );
      }
      const reasonCheck = validateModerationReason(params.reason, true);
      if (!reasonCheck.valid) {
        throw new ClubValidationError(
          "Enter a rejection reason for the club organizers.",
          { reason: reasonCheck.message },
        );
      }

      const emailDelivery =
        await NotificationService.notifyOrganizersOfClubStatusChange({
          club: existing,
          actor: { id: actor.id, fullName: actor.fullName },
          action: "rejected",
          reason: reasonCheck.reason,
        });

      await updateClub(existing.id, {
        statusReason: reasonCheck.reason,
        suspendedBy: actor.id,
        suspendedAt: new Date(),
      });
      await softDeleteClub(existing.id);

      await createClubAuditLog({
        clubId: existing.id,
        clubNameSnapshot: existing.name,
        actorId: actor.id,
        actorRole: actor.role,
        actorNameSnapshot: actor.fullName,
        actorEmailSnapshot: actor.email,
        action: "rejected",
        reason: reasonCheck.reason,
        metadata: { emailDelivery },
      });

      return { club: null, emailDelivery };
    }

    if (params.action === "suspend") {
      if (existing.status !== "verified") {
        throw new ClubStateError(
          "INVALID_CLUB_TRANSITION",
          "Only verified clubs can be suspended.",
        );
      }
      const reasonCheck = validateModerationReason(params.reason, true);
      if (!reasonCheck.valid) {
        throw new ClubValidationError(
          "Enter a suspension reason to notify the club organizers.",
          { reason: reasonCheck.message },
        );
      }

      const updated = await suspendClub(
        existing.id,
        actor.id,
        reasonCheck.reason,
      );
      if (!updated) throw new ClubNotFoundError();

      const emailDelivery =
        await NotificationService.notifyOrganizersOfClubStatusChange({
          club: updated,
          actor: { id: actor.id, fullName: actor.fullName },
          action: "suspended",
          reason: reasonCheck.reason,
        });

      await createClubAuditLog({
        clubId: updated.id,
        clubNameSnapshot: updated.name,
        actorId: actor.id,
        actorRole: actor.role,
        actorNameSnapshot: actor.fullName,
        actorEmailSnapshot: actor.email,
        action: "suspended",
        reason: reasonCheck.reason,
        metadata: { emailDelivery },
      });

      return {
        club: await this.getAdminClubById(updated.id),
        emailDelivery,
      };
    }

    // reactivate
    if (existing.status !== "suspended") {
      throw new ClubStateError(
        "INVALID_CLUB_TRANSITION",
        "Only suspended clubs can be reactivated.",
      );
    }
    const reasonCheck = validateModerationReason(params.reason, false);
    if (!reasonCheck.valid) {
      throw new ClubValidationError(reasonCheck.message, {
        reason: reasonCheck.message,
      });
    }

    const updated = await verifyClub(existing.id, actor.id);
    if (!updated) throw new ClubNotFoundError();

    const emailDelivery =
      await NotificationService.notifyOrganizersOfClubStatusChange({
        club: updated,
        actor: { id: actor.id, fullName: actor.fullName },
        action: "reactivated",
        reason: reasonCheck.reason,
      });

    await createClubAuditLog({
      clubId: updated.id,
      clubNameSnapshot: updated.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      action: "reactivated",
      reason: reasonCheck.reason,
      metadata: { emailDelivery },
    });

    return {
      club: await this.getAdminClubById(updated.id),
      emailDelivery,
    };
  },

  async assignClubOrganizer(
    actor: ManagedClubActor,
    clubId: string,
    params: {
      userId: string;
      elevateIfStudent?: boolean;
      sessionCreatedAt?: number | null;
    },
  ): Promise<AdminClubDto> {
    const club = await findClubById(clubId);
    if (!club) throw new ClubNotFoundError();

    const targetUser = await ensureUserEligibleAsOrganizer({
      actorId: actor.id,
      targetUserId: params.userId,
      elevateIfStudent: Boolean(params.elevateIfStudent),
      sessionCreatedAt: params.sessionCreatedAt,
    });

    const existing = await findClubMembership(club.id, targetUser.id);
    if (existing) {
      if (existing.clubRole === "organizer") {
        throw new ClubConflictError(
          "ALREADY_ORGANIZER",
          "This user is already an organizer of this club.",
        );
      }
      await updateClubMembership(existing.id, {
        clubRole: "organizer",
        grantedBy: actor.id,
        grantedAt: new Date(),
      });
    } else {
      await createClubMembership({
        clubId: club.id,
        userId: targetUser.id,
        clubRole: "organizer",
        grantedBy: actor.id,
      });
    }

    await createClubAuditLog({
      clubId: club.id,
      clubNameSnapshot: club.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      targetUserId: targetUser.id,
      targetNameSnapshot: targetUser.fullName,
      targetEmailSnapshot: targetUser.email,
      action: "organizer_assigned",
    });

    return this.getAdminClubById(club.id);
  },

  async removeClubOrganizer(
    actor: ManagedClubActor,
    clubId: string,
    userId: string,
  ): Promise<AdminClubDto> {
    const club = await findClubById(clubId);
    if (!club) throw new ClubNotFoundError();

    const membership = await findClubMembership(club.id, userId, "organizer");
    if (!membership) {
      throw new ClubNotFoundError(
        "Organizer assignment not found for this club.",
      );
    }

    const targetUser = await findUserById(userId);
    await hardDeleteClubMembership(membership.id);

    await createClubAuditLog({
      clubId: club.id,
      clubNameSnapshot: club.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      targetUserId: targetUser?.id ?? null,
      targetNameSnapshot: targetUser?.fullName ?? null,
      targetEmailSnapshot: targetUser?.email ?? null,
      action: "organizer_removed",
    });

    return this.getAdminClubById(club.id);
  },

  async listAdminClubAuditLogs(params: {
    search?: string;
    action?: ClubAuditAction;
    page?: number;
    limit?: number;
  } = {}) {
    const result = await listClubAuditLogs({
      search: params.search,
      action: params.action,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    });
    return {
      items: result.items.map(toClubAuditLogDto),
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: result.totalPages,
    };
  },

  // --- Organizer Club & Roster Management ---

  async listOrganizerClubs(actor: ManagedClubActor) {
    let clubRows: Club[] = [];
    if (actor.role === "platform_admin") {
      const res = await listClubs({
        limit: 100,
        sortBy: "name",
        sortOrder: "asc",
        includeDeleted: false,
      });
      clubRows = res.items;
    } else {
      const memberships = await listClubMemberships({
        userId: actor.id,
        clubRole: "organizer",
        limit: 100,
      });
      const ids = memberships.items.map((m) => m.clubId);
      if (ids.length > 0) {
        clubRows = await db
          .select()
          .from(clubs)
          .where(and(inArray(clubs.id, ids), isNull(clubs.deletedAt)));
        clubRows.sort((a, b) => a.name.localeCompare(b.name));
      }
    }

    const clubDtos = await hydrateOrganizerClubs(clubRows);

    const recentGovernanceLogs = await db
      .select()
      .from(clubAuditLogs)
      .where(
        and(
          inArray(clubAuditLogs.action, ["suspended", "rejected", "approved", "reactivated"]),
          clubRows.length > 0
            ? or(
                inArray(
                  clubAuditLogs.clubId,
                  clubRows.map((c) => c.id),
                ),
                eq(clubAuditLogs.actorId, actor.id),
              )
            : eq(clubAuditLogs.actorId, actor.id),
        ),
      )
      .limit(10);

    return {
      data: clubDtos,
      notices: recentGovernanceLogs
        .filter((l) => l.action === "suspended" || l.action === "rejected")
        .map(toClubAuditLogDto),
    };
  },

  async getOrganizerClubDetail(
    actor: ManagedClubActor,
    clubId: string,
  ): Promise<OrganizerClubDto> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    const [hydrated] = await hydrateOrganizerClubs([club]);
    return hydrated;
  },

  async proposeClubAsOrganizer(
    actor: ManagedClubActor,
    input: ClubFormInputPayload,
  ): Promise<OrganizerClubDto> {
    const check = validateClubInput(input);
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the highlighted club fields.",
        check.errors,
      );
    }

    const { normalized } = check;
    const slug = await resolveUniqueClubSlug(normalized.slug, normalized.name);

    const created = await createClub({
      name: normalized.name,
      slug,
      category: normalized.category,
      description: normalized.description,
      logoUrl: normalized.logoUrl,
      websiteUrl: normalized.websiteUrl,
      contactEmail: normalized.contactEmail,
      feedSource: normalized.feedSource,
      status: "pending",
      createdBy: actor.id,
    });

    await createClubMembership({
      clubId: created.id,
      userId: actor.id,
      clubRole: "organizer",
      grantedBy: actor.id,
    });

    await createClubAuditLog({
      clubId: created.id,
      clubNameSnapshot: created.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      action: "proposed",
    });

    return this.getOrganizerClubDetail(actor, created.id);
  },

  async updateClubProfileAsOrganizer(
    actor: ManagedClubActor,
    clubId: string,
    input: ClubFormInputPayload,
  ): Promise<OrganizerClubDto> {
    const existing = await assertCanManageClubAsOrganizer(actor, clubId);
    if (existing.status === "suspended" && actor.role !== "platform_admin") {
      throw new ClubStateError(
        "CLUB_SUSPENDED",
        "Suspended clubs cannot be edited until reactivated by an administrator.",
      );
    }

    const check = validateClubInput({ ...input, name: input.name ?? existing.name });
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the highlighted club fields.",
        check.errors,
      );
    }

    const { normalized } = check;
    const updated = await updateClub(existing.id, {
      name: normalized.name,
      category: normalized.category,
      description: normalized.description,
      logoUrl: normalized.logoUrl,
      websiteUrl: normalized.websiteUrl,
      contactEmail: normalized.contactEmail,
      feedSource: normalized.feedSource,
    });
    if (!updated) throw new ClubNotFoundError();

    await createClubAuditLog({
      clubId: updated.id,
      clubNameSnapshot: updated.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      action: "updated",
    });

    return this.getOrganizerClubDetail(actor, updated.id);
  },

  async listClubRoster(
    actor: ManagedClubActor,
    clubId: string,
    params: {
      roleFilter?: "all" | "member" | "organizer";
      search?: string;
      page?: number;
      limit?: number;
    } = {},
  ) {
    await assertCanManageClubAsOrganizer(actor, clubId);
    const clubRole =
      params.roleFilter && params.roleFilter !== "all"
        ? params.roleFilter
        : undefined;

    const result = await listClubMembersWithUsers({
      clubId,
      clubRole,
      search: params.search,
      page: params.page ?? 1,
      limit: params.limit ?? 20,
    });

    const data: ClubMemberDto[] = result.items.map((row) => ({
      membershipId: row.membershipId,
      clubId: row.clubId,
      userId: row.userId,
      clubRole: row.clubRole,
      memberTitle: row.memberTitle,
      notes: row.notes,
      grantedAt: row.grantedAt.toISOString(),
      fullName: row.fullName,
      email: row.email,
      studentId: row.studentId,
      faculty: row.faculty,
      platformRole: row.platformRole,
      isActive: row.isActive,
    }));

    return {
      data,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      },
    };
  },

  async exportClubRosterCsv(
    actor: ManagedClubActor,
    clubId: string,
    search?: string,
  ): Promise<{ filename: string; csv: string }> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    const result = await listClubMembersWithUsers({
      clubId,
      search,
      page: 1,
      limit: 100,
    });

    const header = [
      "Full Name",
      "Email",
      "Student ID",
      "Faculty",
      "Club Role",
      "Title / Position",
      "Notes",
      "Joined At (GMT+7)",
    ].join(",");

    const formatter = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });

    const lines = result.items.map((row) =>
      [
        escapeCsvCell(row.fullName),
        escapeCsvCell(row.email),
        escapeCsvCell(row.studentId ?? ""),
        escapeCsvCell(row.faculty ?? ""),
        escapeCsvCell(row.clubRole),
        escapeCsvCell(row.memberTitle ?? ""),
        escapeCsvCell(row.notes ?? ""),
        escapeCsvCell(formatter.format(row.grantedAt)),
      ].join(","),
    );

    const safeSlug = club.slug.replace(/[^a-z0-9-]/gi, "-");
    return {
      filename: `roster-${safeSlug}.csv`,
      csv: [header, ...lines].join("\r\n"),
    };
  },

  async searchStudentCandidates(
    actor: ManagedClubActor,
    clubId: string,
    query: string,
  ): Promise<ClubCandidateUserDto[]> {
    await assertCanManageClubAsOrganizer(actor, clubId);
    const trimmed = query.trim();
    if (!trimmed) return [];

    const pattern = `%${escapeLike(trimmed)}%`;
    const matchedUsers = await db
      .select({
        id: users.id,
        fullName: users.fullName,
        email: users.email,
        studentId: users.studentId,
        faculty: users.faculty,
        role: users.role,
      })
      .from(users)
      .where(
        and(
          eq(users.isActive, true),
          or(
            ilike(users.fullName, pattern),
            ilike(users.email, pattern),
            ilike(users.studentId, pattern),
          ) as SQL,
        ),
      )
      .orderBy(asc(users.fullName))
      .limit(15);

    if (matchedUsers.length === 0) return [];

    const existingRows = await db
      .select({
        userId: clubMemberships.userId,
        clubRole: clubMemberships.clubRole,
      })
      .from(clubMemberships)
      .where(
        and(
          eq(clubMemberships.clubId, clubId),
          inArray(
            clubMemberships.userId,
            matchedUsers.map((u) => u.id),
          ),
        ),
      );
    const existingMap = new Map(existingRows.map((r) => [r.userId, r.clubRole]));

    return matchedUsers.map((u) => ({
      id: u.id,
      fullName: u.fullName,
      email: u.email,
      studentId: u.studentId,
      faculty: u.faculty,
      platformRole: u.role,
      existingClubRole: existingMap.get(u.id) ?? null,
    }));
  },

  async addClubMember(
    actor: ManagedClubActor,
    clubId: string,
    input: {
      userId: string;
      memberTitle?: string | null;
      notes?: string | null;
    },
  ): Promise<ClubMemberDto> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    if (club.status === "suspended" && actor.role !== "platform_admin") {
      throw new ClubStateError(
        "CLUB_SUSPENDED",
        "Suspended clubs cannot add members until reactivated.",
      );
    }

    if (!isUuid(input.userId)) {
      throw new ClubValidationError("Select a valid student account.", {
        userId: "Select a valid student account.",
      });
    }

    const check = validateClubMemberInput(input);
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the member details.",
        check.errors,
      );
    }

    const target = await findUserById(input.userId);
    if (!target || !target.isActive) {
      throw new ClubNotFoundError("Active user account not found.");
    }

    const existing = await findClubMembership(club.id, target.id);
    if (existing) {
      throw new ClubConflictError(
        "ALREADY_MEMBER",
        existing.clubRole === "organizer"
          ? "This user is already an organizer of the club."
          : "This student is already in the club member roster.",
      );
    }

    const created = await createClubMembership({
      clubId: club.id,
      userId: target.id,
      clubRole: "member",
      memberTitle: check.normalized.memberTitle,
      notes: check.normalized.notes,
      grantedBy: actor.id,
    });

    await createClubAuditLog({
      clubId: club.id,
      clubNameSnapshot: club.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      targetUserId: target.id,
      targetNameSnapshot: target.fullName,
      targetEmailSnapshot: target.email,
      action: "member_added",
      metadata: check.normalized.memberTitle
        ? { memberTitle: check.normalized.memberTitle }
        : null,
    });

    await NotificationService.notifyStudentAddedToClub({
      club,
      student: { id: target.id, email: target.email, fullName: target.fullName },
      addedBy: { fullName: actor.fullName },
      memberTitle: check.normalized.memberTitle,
    }).catch((err) => {
      console.error("[ClubManagementService] Member welcome email error:", err);
    });

    const roster = await listClubMembersWithUsers({
      clubId: club.id,
      search: target.email,
      limit: 5,
    });
    const matched = roster.items.find((r) => r.membershipId === created.id);
    if (!matched) {
      throw new ClubNotFoundError("Member record could not be loaded.");
    }

    return {
      membershipId: matched.membershipId,
      clubId: matched.clubId,
      userId: matched.userId,
      clubRole: matched.clubRole,
      memberTitle: matched.memberTitle,
      notes: matched.notes,
      grantedAt: matched.grantedAt.toISOString(),
      fullName: matched.fullName,
      email: matched.email,
      studentId: matched.studentId,
      faculty: matched.faculty,
      platformRole: matched.platformRole,
      isActive: matched.isActive,
    };
  },

  async updateClubMember(
    actor: ManagedClubActor,
    clubId: string,
    membershipId: string,
    input: { memberTitle?: string | null; notes?: string | null },
  ): Promise<ClubMemberDto> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    if (club.status === "suspended" && actor.role !== "platform_admin") {
      throw new ClubStateError(
        "CLUB_SUSPENDED",
        "Suspended clubs cannot update members until reactivated.",
      );
    }

    if (!isUuid(membershipId)) {
      throw new ClubNotFoundError("Invalid membership identifier.");
    }

    const existing = await findClubMembershipById(membershipId);
    if (!existing || existing.clubId !== club.id) {
      throw new ClubNotFoundError("Member record not found.");
    }
    if (existing.clubRole !== "member") {
      throw new ClubPermissionError(
        "Organizer assignments can only be changed by a platform administrator.",
      );
    }

    const check = validateClubMemberInput(input);
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the member details.",
        check.errors,
      );
    }

    await updateClubMembership(existing.id, {
      memberTitle: check.normalized.memberTitle,
      notes: check.normalized.notes,
    });

    const target = await findUserById(existing.userId);
    await createClubAuditLog({
      clubId: club.id,
      clubNameSnapshot: club.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      targetUserId: target?.id ?? null,
      targetNameSnapshot: target?.fullName ?? null,
      targetEmailSnapshot: target?.email ?? null,
      action: "member_updated",
    });

    const roster = await listClubMembersWithUsers({
      clubId: club.id,
      clubRole: "member",
      limit: 100,
    });
    const matched = roster.items.find((r) => r.membershipId === existing.id);
    if (!matched) throw new ClubNotFoundError("Member record not found.");

    return {
      membershipId: matched.membershipId,
      clubId: matched.clubId,
      userId: matched.userId,
      clubRole: matched.clubRole,
      memberTitle: matched.memberTitle,
      notes: matched.notes,
      grantedAt: matched.grantedAt.toISOString(),
      fullName: matched.fullName,
      email: matched.email,
      studentId: matched.studentId,
      faculty: matched.faculty,
      platformRole: matched.platformRole,
      isActive: matched.isActive,
    };
  },

  async removeClubMember(
    actor: ManagedClubActor,
    clubId: string,
    membershipId: string,
  ): Promise<void> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    if (club.status === "suspended" && actor.role !== "platform_admin") {
      throw new ClubStateError(
        "CLUB_SUSPENDED",
        "Suspended clubs cannot remove members until reactivated.",
      );
    }

    if (!isUuid(membershipId)) {
      throw new ClubNotFoundError("Invalid membership identifier.");
    }

    const existing = await findClubMembershipById(membershipId);
    if (!existing || existing.clubId !== club.id) {
      throw new ClubNotFoundError("Member record not found.");
    }
    if (existing.clubRole !== "member") {
      throw new ClubPermissionError(
        "Only administrators can remove club organizers.",
      );
    }

    const target = await findUserById(existing.userId);
    await hardDeleteClubMembership(existing.id);

    await createClubAuditLog({
      clubId: club.id,
      clubNameSnapshot: club.name,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      targetUserId: target?.id ?? null,
      targetNameSnapshot: target?.fullName ?? null,
      targetEmailSnapshot: target?.email ?? null,
      action: "member_removed",
    });
  },

  async previewClubNotificationAudience(
    actor: ManagedClubActor,
    clubId: string,
    params: {
      audiences: ClubAnnouncementAudience[];
      eventId?: string | null;
    },
  ): Promise<{ recipientCount: number }> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    if (params.eventId) {
      if (!isUuid(params.eventId)) {
        throw new ClubValidationError("Invalid event identifier.", {
          eventId: "Invalid event identifier.",
        });
      }
      const ev = await findEventById(params.eventId);
      if (!ev || ev.clubId !== club.id) {
        throw new ClubValidationError("Selected event does not belong to this club.", {
          eventId: "Selected event does not belong to this club.",
        });
      }
    }

    if (params.audiences.length === 0) {
      return { recipientCount: 0 };
    }

    const recipients = await NotificationService.resolveManualClubAudience({
      clubId: club.id,
      eventId: params.eventId ?? null,
      audiences: params.audiences,
    });
    return { recipientCount: recipients.length };
  },

  async sendClubNotification(
    actor: ManagedClubActor,
    clubId: string,
    input: {
      subject?: string;
      message?: string;
      audiences?: string[];
      eventId?: string | null;
    },
  ): Promise<{
    announcement: ClubAnnouncementDto;
    emailDelivery: EmailDispatchSummaryDto;
  }> {
    const club = await assertCanManageClubAsOrganizer(actor, clubId);
    if (club.status !== "verified") {
      throw new ClubStateError(
        "CLUB_NOT_VERIFIED",
        club.status === "suspended"
          ? "Suspended clubs cannot send notifications until reactivated."
          : "Only verified clubs can send member/follower notifications.",
      );
    }

    const check = validateAnnouncementInput(input);
    if (!check.valid) {
      throw new ClubValidationError(
        "Please fix the notification fields.",
        check.errors,
      );
    }

    let linkedEvent = null;
    if (check.normalized.eventId) {
      if (!isUuid(check.normalized.eventId)) {
        throw new ClubValidationError("Invalid event selected.", {
          eventId: "Invalid event selected.",
        });
      }
      linkedEvent = await findEventById(check.normalized.eventId);
      if (!linkedEvent || linkedEvent.clubId !== club.id) {
        throw new ClubValidationError(
          "Selected event does not belong to this club.",
          { eventId: "Selected event does not belong to this club." },
        );
      }
    }

    const result = await NotificationService.sendManualClubNotification({
      actor: { id: actor.id, fullName: actor.fullName },
      club,
      event: linkedEvent,
      audiences: check.normalized.audiences,
      subject: check.normalized.subject,
      message: check.normalized.message,
    });

    return {
      announcement: toAnnouncementDto(
        result.announcement,
        linkedEvent?.title ?? null,
      ),
      emailDelivery: result.emailDelivery,
    };
  },

  async listClubNotificationHistory(
    actor: ManagedClubActor,
    clubId: string,
    params: { page?: number; limit?: number } = {},
  ) {
    await assertCanManageClubAsOrganizer(actor, clubId);
    const result = await listClubAnnouncements({
      clubId,
      page: params.page ?? 1,
      limit: params.limit ?? 15,
    });

    const eventIds = Array.from(
      new Set(
        result.items
          .map((item) => item.eventId)
          .filter((id): id is string => Boolean(id)),
      ),
    );
    const eventTitles = new Map<string, string>();
    if (eventIds.length > 0) {
      const evRows = await db
        .select({ id: events.id, title: events.title })
        .from(events)
        .where(inArray(events.id, eventIds));
      for (const row of evRows) {
        eventTitles.set(row.id, row.title);
      }
    }

    return {
      data: result.items.map((row) =>
        toAnnouncementDto(
          row,
          row.eventId ? (eventTitles.get(row.eventId) ?? null) : null,
        ),
      ),
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      },
    };
  },
};
