import "server-only";

import { and, inArray, isNull } from "drizzle-orm";
import {
  attachMediaAssetsToEvent,
  clubs,
  countActiveRegistrationsByEventIds,
  countSyncedCalendarLinksByEventIds,
  createEvent,
  createEventAuditLog,
  createEventResource,
  deleteMediaAsset,
  findClubById,
  findClubMembership,
  findEventById,
  findEventBySlug,
  findEventResourceById,
  findTagBySlug,
  getEventLifecycleStatus,
  hardDeleteEvent,
  hardDeleteEventResource,
  listClubMemberships,
  listClubs,
  listEventAuditLogs,
  listEventRegistrants,
  listEventResources,
  listEvents,
  listTags,
  listTagsByEventIds,
  markCalendarLinksForEvent,
  replaceEventTags,
  softDeleteEvent,
  updateCalendarEventLink,
  updateEvent,
  updateEventResource,
  updateEventWithVersion,
  users,
  type Club,
  type Event,
  type EventAuditLog,
  type EventLifecycleStatus,
  type EventPublicationStatus,
  type Tag,
  type User,
} from "@/database";
import {
  deleteGoogleCalendarEvent,
  getValidGoogleAccessToken,
  patchGoogleCalendarEvent,
} from "@/lib/google-calendar";
import type {
  EventAuditNoticeDto,
  EventClubDto,
  EventConflictPayload,
  EventFormat,
  EventRegistrantDto,
  EventResourceDto,
  EventTagDto,
  ManagedClubOption,
  OrganizerEventDetailDto,
  OrganizerEventDto,
} from "@/lib/events/types";
import {
  escapeCsvCell,
  extractInternalMediaAssetId,
  slugifyEventTitle,
  validateEventFormPayload,
  validateEventResourceInput,
  type EventFormInputPayload,
} from "@/lib/events/validation";
import { db } from "@/server/db";
import { EventNotFoundError } from "@/server/error";
import type { EmailDispatchSummary } from "@/server/notifications/emailService";
import { NotificationService } from "@/server/notifications/notificationService";

export class EventValidationError extends Error {
  readonly code = "VALIDATION_ERROR";
  readonly fieldErrors: Record<string, string>;

  constructor(message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "EventValidationError";
    this.fieldErrors = fieldErrors;
  }
}

export class EventPermissionError extends Error {
  readonly code = "FORBIDDEN";

  constructor(message = "You do not have permission to manage this event.") {
    super(message);
    this.name = "EventPermissionError";
  }
}

export class EventStateError extends Error {
  readonly code: string;

  constructor(code: string, message: string) {
    super(message);
    this.name = "EventStateError";
    this.code = code;
  }
}

export class ConcurrentEditError extends Error {
  readonly code = "EVENT_CONCURRENT_EDIT";
  readonly payload: EventConflictPayload;

  constructor(payload: EventConflictPayload) {
    super("This event was updated by another team member while you were editing.");
    this.name = "ConcurrentEditError";
    this.payload = payload;
  }
}

function deriveEventFormat(event: Event): EventFormat {
  const hasMeetingUrl = Boolean(event.meetingUrl?.trim());
  const hasPhysicalLocation = Boolean(
    event.locationName?.trim() || event.locationAddress?.trim(),
  );
  if (hasMeetingUrl && hasPhysicalLocation) return "Hybrid";
  if (hasMeetingUrl) return "Online";
  return "Offline";
}

function toClubDto(club: Club | undefined): EventClubDto | null {
  if (!club) return null;
  return {
    id: club.id,
    name: club.name,
    slug: club.slug,
    logoUrl: club.logoUrl,
    description: club.description,
    websiteUrl: club.websiteUrl,
    contactEmail: club.contactEmail,
  };
}

function toTagDto(tag: Tag): EventTagDto {
  return {
    id: tag.id,
    name: tag.name,
    slug: tag.slug,
    color: tag.color,
  };
}

function toManagedClubOption(club: Club): ManagedClubOption {
  return {
    id: club.id,
    name: club.name,
    slug: club.slug,
    status: club.status,
    statusReason: club.statusReason ?? null,
    logoUrl: club.logoUrl,
  };
}

function toAuditDto(row: EventAuditLog): EventAuditNoticeDto {
  return {
    id: row.id,
    eventId: row.eventId,
    clubId: row.clubId,
    actorRole: row.actorRole,
    actorNameSnapshot: row.actorNameSnapshot,
    eventTitleSnapshot: row.eventTitleSnapshot,
    action: row.action,
    reason: row.reason,
    metadata: row.metadata ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function resolveUniqueEventSlug(title: string): Promise<string> {
  const base = slugifyEventTitle(title);
  if (!(await findEventBySlug(base))) {
    return base;
  }
  for (let i = 2; i <= 10; i += 1) {
    const candidate = `${base.slice(0, 74)}-${i}`;
    if (!(await findEventBySlug(candidate))) {
      return candidate;
    }
  }
  const suffix = Math.random().toString(36).slice(2, 7);
  return `${base.slice(0, 72)}-${suffix}`;
}

async function resolveEventTagIdsWithDrl(
  tagIds: string[],
  hasDrl: boolean,
): Promise<string[]> {
  const drlTag = await findTagBySlug("drl");
  const filtered = new Set(tagIds.filter(Boolean));
  if (drlTag) {
    if (hasDrl) {
      filtered.add(drlTag.id);
    } else {
      filtered.delete(drlTag.id);
    }
  }
  return Array.from(filtered);
}

async function syncBestEffortGoogleCalendarUpdates(
  event: Event,
  action: "patch" | "delete",
): Promise<number> {
  const startIso = event.startAt?.toISOString();
  const endIso = event.endAt?.toISOString();
  const targetStatus = action === "patch" ? "pending" : "removed";
  if (action === "patch" && (!startIso || !endIso)) return 0;

  const targets = await markCalendarLinksForEvent(event.id, targetStatus);
  if (targets.length === 0) return 0;

  const hasGoogleConfig = Boolean(
    process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
  );
  if (!hasGoogleConfig) {
    return targets.length;
  }

  const locationSummary = [
    event.locationName,
    event.locationAddress,
    event.meetingUrl,
  ]
    .filter(Boolean)
    .join(" · ");

  await Promise.allSettled(
    targets.map(async (target) => {
      if (!target.providerEventId) return;
      try {
        const accessToken = await getValidGoogleAccessToken({
          id: target.connectionId,
          userId: target.userId,
          accessToken: target.accessToken,
          refreshToken: target.refreshToken,
          syncToken: target.syncToken,
          tokenExpiresAt: target.tokenExpiresAt,
        });

        if (action === "patch") {
          if (!startIso || !endIso) return;
          await patchGoogleCalendarEvent({
            accessToken,
            providerCalendarId: target.providerCalendarId,
            providerEventId: target.providerEventId,
            title: event.title,
            location: locationSummary,
            description: event.description,
            startIso,
            endIso,
          });
          await updateCalendarEventLink(target.linkId, {
            syncStatus: "synced",
            lastSyncedAt: new Date(),
            lastError: null,
          });
        } else {
          await deleteGoogleCalendarEvent({
            accessToken,
            providerCalendarId: target.providerCalendarId,
            providerEventId: target.providerEventId,
          });
        }
      } catch (err) {
        await updateCalendarEventLink(target.linkId, {
          lastError:
            err instanceof Error ? err.message.slice(0, 250) : "Sync error",
        }).catch(() => undefined);
      }
    }),
  );

  return targets.length;
}

async function enrichOrganizerEvents(rows: Event[]): Promise<OrganizerEventDto[]> {
  if (rows.length === 0) return [];
  const eventIds = rows.map((row) => row.id);
  const clubIds = Array.from(
    new Set(rows.map((row) => row.clubId).filter((id): id is string => Boolean(id))),
  );

  const [clubRows, tagsByEventId, regCounts, syncCounts, resourceCounts] =
    await Promise.all([
      clubIds.length > 0
        ? db
            .select()
            .from(clubs)
            .where(and(inArray(clubs.id, clubIds), isNull(clubs.deletedAt)))
        : Promise.resolve([] as Club[]),
      listTagsByEventIds(eventIds),
      countActiveRegistrationsByEventIds(eventIds),
      countSyncedCalendarLinksByEventIds(eventIds),
      Promise.all(
        eventIds.map(async (id) => {
          const res = await listEventResources({ eventId: id, limit: 1 });
          return [id, res.total] as const;
        }),
      ),
    ]);

  const clubsById = new Map(clubRows.map((club) => [club.id, club]));
  const resCountMap = new Map(resourceCounts);
  const now = new Date();

  return rows.map((row) => {
    const rawTags = tagsByEventId.get(row.id) ?? [];
    const tagDtos = rawTags.map(toTagDto);
    const hasDrl =
      tagDtos.some((t) => t.slug === "drl") || Boolean(row.drlCategory);
    const categoryTag = tagDtos.find((t) => t.slug !== "drl");
    const lifecycle = getEventLifecycleStatus(row, now);
    const resCount = resCountMap.get(row.id) ?? 0;

    return {
      id: row.id,
      slug: row.slug,
      title: row.title,
      description: row.description,
      bannerUrl: row.bannerUrl,
      clubId: row.clubId,
      startAt: row.startAt?.toISOString() ?? null,
      endAt: row.endAt?.toISOString() ?? null,
      registrationDeadline: row.registrationDeadline
        ? row.registrationDeadline.toISOString()
        : null,
      locationName: row.locationName,
      locationAddress: row.locationAddress,
      meetingUrl: row.meetingUrl,
      registrationUrl: row.registrationUrl,
      publicationStatus: row.publicationStatus,
      lifecycle,
      format: deriveEventFormat(row),
      hasDrl,
      capacity: row.capacity ?? null,
      drlPoints: row.drlPoints ?? null,
      drlCategory: (row.drlCategory as OrganizerEventDto["drlCategory"]) ?? null,
      deletionReason: row.deletionReason ?? null,
      category: categoryTag?.name ?? "Event",
      club: row.clubId ? toClubDto(clubsById.get(row.clubId)) : null,
      tags: tagDtos,
      registeredCount: regCounts.get(row.id) ?? 0,
      syncedCalendarCount: syncCounts.get(row.id) ?? 0,
      canHardDelete:
        row.publicationStatus === "draft" &&
        lifecycle !== "archived" &&
        resCount === 0,
      isArchived: lifecycle === "archived",
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  });
}

async function getUserNamesByIds(ids: string[]): Promise<Map<string, string>> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  const map = new Map<string, string>();
  if (unique.length === 0) return map;
  const rows = await db
    .select({ id: users.id, fullName: users.fullName })
    .from(users)
    .where(inArray(users.id, unique));
  for (const row of rows) {
    map.set(row.id, row.fullName);
  }
  return map;
}

export type ManagedEventActor = Pick<User, "id" | "email" | "fullName" | "role">;

export const EventManagementService = {
  async getManagedClubsForUser(
    actor: ManagedEventActor,
  ): Promise<ManagedClubOption[]> {
    if (actor.role === "platform_admin") {
      const result = await listClubs({
        limit: 200,
        sortBy: "name",
        sortOrder: "asc",
      });
      return result.items.map(toManagedClubOption);
    }

    if (actor.role !== "club_organizer") {
      return [];
    }

    const memberships = await listClubMemberships({
      userId: actor.id,
      clubRole: "organizer",
      limit: 100,
    });
    const clubIds = memberships.items.map((m) => m.clubId);
    if (clubIds.length === 0) return [];

    const rows = await db
      .select()
      .from(clubs)
      .where(and(inArray(clubs.id, clubIds), isNull(clubs.deletedAt)));

    rows.sort((a, b) => a.name.localeCompare(b.name));
    return rows.map(toManagedClubOption);
  },

  async getActivePlatformTags(): Promise<EventTagDto[]> {
    const result = await listTags({
      isActive: true,
      limit: 100,
      sortBy: "name",
      sortOrder: "asc",
    });
    return result.items.map(toTagDto);
  },

  async assertCanManageEvent(
    actor: ManagedEventActor,
    event: Event,
  ): Promise<void> {
    if (actor.role === "platform_admin") return;
    if (actor.role !== "club_organizer" || !event.clubId) {
      throw new EventPermissionError();
    }
    const membership = await findClubMembership(event.clubId, actor.id, "organizer");
    if (!membership) {
      throw new EventPermissionError(
        "You can only manage events belonging to your assigned clubs.",
      );
    }
  },

  async assertCanManageClub(
    actor: ManagedEventActor,
    clubId: string | null,
    requireVerified: boolean,
  ): Promise<Club | null> {
    if (!clubId) {
      if (actor.role === "platform_admin" && !requireVerified) {
        return null;
      }
      throw new EventValidationError("Select an organizing club.", {
        clubId: "Select an organizing club.",
      });
    }

    const club = await findClubById(clubId);
    if (!club) {
      throw new EventValidationError("Selected club could not be found.", {
        clubId: "Selected club could not be found.",
      });
    }

    if (actor.role !== "platform_admin") {
      const membership = await findClubMembership(club.id, actor.id, "organizer");
      if (!membership) {
        throw new EventPermissionError(
          "You are not an organizer for the selected club.",
        );
      }
      if (club.status === "suspended") {
        throw new EventStateError(
          "CLUB_SUSPENDED",
          "This club is currently suspended and cannot create, edit, or publish events.",
        );
      }
    }

    if (requireVerified && club.status !== "verified") {
      throw new EventStateError(
        "CLUB_NOT_VERIFIED",
        "Only verified clubs can publish events.",
      );
    }

    return club;
  },

  async listManagedEvents(
    actor: ManagedEventActor,
    params: {
      scope: "organizer" | "admin";
      search?: string;
      clubId?: string;
      status?: EventPublicationStatus | "all";
      lifecycle?: EventLifecycleStatus | "all";
      page?: number;
      limit?: number;
    },
  ) {
    const clubsList = await this.getManagedClubsForUser(actor);
    const tags = await this.getActivePlatformTags();
    const allowedClubIds = clubsList.map((c) => c.id);

    let filterClubId: string | undefined;
    let filterClubIds: string[] | undefined;

    if (params.scope === "admin" && actor.role === "platform_admin") {
      if (params.clubId && params.clubId !== "all") {
        filterClubId = params.clubId;
      }
    } else {
      if (params.clubId && params.clubId !== "all") {
        if (
          actor.role !== "platform_admin" &&
          !allowedClubIds.includes(params.clubId)
        ) {
          throw new EventPermissionError(
            "You do not have access to events for that club.",
          );
        }
        filterClubId = params.clubId;
      } else if (actor.role !== "platform_admin") {
        filterClubIds = allowedClubIds;
      }
    }

    const paginated = await listEvents({
      page: params.page ?? 1,
      limit: params.limit ?? 12,
      sortBy: "updatedAt",
      sortOrder: "desc",
      search: params.search?.trim() || undefined,
      clubId: filterClubId,
      clubIds: filterClubIds,
      publicationStatus:
        params.status && params.status !== "all" ? params.status : undefined,
      lifecycle:
        params.lifecycle && params.lifecycle !== "all"
          ? params.lifecycle
          : undefined,
      includeDeleted: false,
    });

    const data = await enrichOrganizerEvents(paginated.items);

    const adminNoticesResult =
      params.scope === "organizer" && allowedClubIds.length > 0
        ? await listEventAuditLogs({
            clubIds: actor.role === "platform_admin" ? undefined : allowedClubIds,
            actorRole: "platform_admin",
            actions: ["cancelled", "soft_deleted", "hard_deleted"],
            page: 1,
            limit: 6,
          })
        : null;

    return {
      data,
      meta: {
        total: paginated.total,
        page: paginated.page,
        limit: paginated.limit,
        totalPages: paginated.totalPages,
      },
      clubs: clubsList,
      tags,
      adminNotices: adminNoticesResult
        ? adminNoticesResult.items.map(toAuditDto)
        : [],
    };
  },

  async getManagedEventById(
    actor: ManagedEventActor,
    eventId: string,
  ): Promise<OrganizerEventDetailDto> {
    const event = await findEventById(eventId);
    if (!event) {
      throw new EventNotFoundError("The requested event could not be found.");
    }
    await this.assertCanManageEvent(actor, event);

    const [summary] = await enrichOrganizerEvents([event]);
    const [resourcesResult, auditResult, names] = await Promise.all([
      listEventResources({
        eventId: event.id,
        limit: 100,
        sortBy: "sortOrder",
        sortOrder: "asc",
      }),
      listEventAuditLogs({ eventId: event.id, page: 1, limit: 25 }),
      getUserNamesByIds([event.createdBy, event.updatedBy ?? ""]),
    ]);

    const resources: EventResourceDto[] = resourcesResult.items.map((item) => ({
      id: item.id,
      resourceType: item.resourceType,
      title: item.title,
      url: item.url,
      description: item.description,
      sortOrder: item.sortOrder,
    }));

    return {
      ...summary,
      publishedAt: event.publishedAt ? event.publishedAt.toISOString() : null,
      cancelledAt: event.cancelledAt ? event.cancelledAt.toISOString() : null,
      createdByName: names.get(event.createdBy) ?? null,
      updatedByName: event.updatedBy ? names.get(event.updatedBy) ?? null : null,
      resources,
      auditLogs: auditResult.items.map(toAuditDto),
    };
  },

  async createManagedEvent(
    actor: ManagedEventActor,
    input: EventFormInputPayload & {
      resources?: Array<{
        resourceType: string;
        title: string;
        url: string;
        description?: string | null;
      }>;
    },
  ): Promise<OrganizerEventDetailDto> {
    const mode = input.mode === "publish" ? "publish" : "draft";
    const validation = validateEventFormPayload(input, {
      mode,
      requireClub: actor.role !== "platform_admin",
    });

    if (!validation.valid) {
      throw new EventValidationError(
        "Please fix the highlighted event fields.",
        validation.errors,
      );
    }

    const { normalized } = validation;
    const managedClub = await this.assertCanManageClub(
      actor,
      normalized.clubId,
      mode === "publish",
    );

    const resolvedTagIds = await resolveEventTagIdsWithDrl(
      normalized.tagIds,
      normalized.hasDrl,
    );
    if (mode === "publish" && resolvedTagIds.length === 0) {
      throw new EventValidationError("Select at least one tag before publishing.", {
        tagIds: "Select at least one tag before publishing.",
      });
    }

    const slug = await resolveUniqueEventSlug(normalized.title);
    const now = new Date();
    const created = await createEvent({
      slug,
      title: normalized.title,
      description: normalized.description,
      bannerUrl: normalized.bannerUrl,
      clubId: normalized.clubId,
      createdBy: actor.id,
      updatedBy: actor.id,
      capacity: normalized.capacity,
      drlPoints: normalized.drlPoints,
      drlCategory: normalized.drlCategory,
      startAt: normalized.startAt,
      endAt: normalized.endAt,
      registrationDeadline: normalized.registrationDeadline,
      locationName: normalized.locationName,
      locationAddress: normalized.locationAddress,
      meetingUrl: normalized.meetingUrl,
      registrationUrl: normalized.registrationUrl,
      publicationStatus: mode === "publish" ? "published" : "draft",
      publishedAt: mode === "publish" ? now : null,
    });

    await replaceEventTags(created.id, resolvedTagIds);

    const mediaIdsToAttach: string[] = [];
    const bannerMediaId = extractInternalMediaAssetId(normalized.bannerUrl);
    if (bannerMediaId) mediaIdsToAttach.push(bannerMediaId);

    if (input.resources && input.resources.length > 0) {
      for (let i = 0; i < input.resources.length; i += 1) {
        const resCheck = validateEventResourceInput(input.resources[i]);
        if (!resCheck.valid) continue;
        const r = resCheck.normalized;
        await createEventResource({
          eventId: created.id,
          resourceType: r.resourceType,
          title: r.title,
          url: r.url,
          description: r.description,
          sortOrder: i,
          addedBy: actor.id,
        }).catch(() => undefined);
        const mediaId = extractInternalMediaAssetId(r.url);
        if (mediaId) mediaIdsToAttach.push(mediaId);
      }
    }

    if (mediaIdsToAttach.length > 0) {
      await attachMediaAssetsToEvent(mediaIdsToAttach, created.id, actor.id);
    }

    await createEventAuditLog({
      eventId: created.id,
      clubId: created.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: created.title,
      action: mode === "publish" ? "published" : "created",
      metadata: { initialStatus: created.publicationStatus },
    });

    if (mode === "publish") {
      const allTags = await listTags({ limit: 100 });
      const tagMap = new Map(allTags.items.map((t) => [t.id, t]));
      const eventTagList = resolvedTagIds
        .map((id) => tagMap.get(id))
        .filter((t): t is Tag => Boolean(t));
      await NotificationService.notifyClubEventPublished({
        event: created,
        club: managedClub,
        tags: eventTagList,
      }).catch((err) => {
        console.error("[EventManagementService] Publish notification error:", err);
      });
    }

    return this.getManagedEventById(actor, created.id);
  },

  async updateManagedEvent(
    actor: ManagedEventActor,
    eventId: string,
    input: EventFormInputPayload & { expectedUpdatedAt?: string },
  ): Promise<{
    event: OrganizerEventDetailDto;
    sideEffects: {
      scheduleOrVenueChanged: boolean;
      affectedCalendarLinks: number;
    };
  }> {
    const existing = await findEventById(eventId);
    if (!existing) {
      throw new EventNotFoundError("The requested event could not be found.");
    }
    await this.assertCanManageEvent(actor, existing);

    if (existing.publicationStatus === "cancelled") {
      throw new EventStateError(
        "CANCELLED_EVENT_LOCKED",
        "Cancelled events cannot be edited.",
      );
    }

    if (actor.role !== "platform_admin" && existing.clubId) {
      await this.assertCanManageClub(
        actor,
        existing.clubId,
        existing.publicationStatus === "published",
      );
    }

    const mode = existing.publicationStatus === "published" ? "publish" : "draft";
    const validation = validateEventFormPayload(input, {
      mode,
      requireClub: actor.role !== "platform_admin",
      skipFutureStartCheck: true,
    });
    if (!validation.valid) {
      throw new EventValidationError(
        "Please fix the highlighted event fields.",
        validation.errors,
      );
    }

    const { normalized } = validation;
    const isArchivedPublished =
      existing.publicationStatus === "published" &&
      getEventLifecycleStatus(existing) === "archived";

    if (isArchivedPublished && actor.role !== "platform_admin") {
      const startChanged =
        normalized.startAt.getTime() !== existing.startAt?.getTime();
      const endChanged =
        normalized.endAt.getTime() !== existing.endAt?.getTime();
      const deadlineChanged =
        (normalized.registrationDeadline?.getTime() ?? null) !==
        (existing.registrationDeadline?.getTime() ?? null);

      if (startChanged || endChanged || deadlineChanged) {
        throw new EventStateError(
          "ARCHIVED_SCHEDULE_LOCKED",
          "Past/archived event schedules are locked. You can still update descriptions and recap resources.",
        );
      }
    }

    if (normalized.clubId !== existing.clubId) {
      await this.assertCanManageClub(
        actor,
        normalized.clubId,
        existing.publicationStatus === "published",
      );
    }

    const resolvedTagIds = await resolveEventTagIdsWithDrl(
      normalized.tagIds,
      normalized.hasDrl,
    );
    if (mode === "publish" && resolvedTagIds.length === 0) {
      throw new EventValidationError(
        "Published events must retain at least one tag.",
        { tagIds: "Select at least one tag." },
      );
    }

    const expectedUpdatedAt = input.expectedUpdatedAt
      ? new Date(input.expectedUpdatedAt)
      : existing.updatedAt;

    if (Number.isNaN(expectedUpdatedAt.getTime())) {
      throw new EventValidationError("Invalid version timestamp.", {
        expectedUpdatedAt: "Invalid version timestamp.",
      });
    }

    const updated = await updateEventWithVersion(eventId, expectedUpdatedAt, {
      title: normalized.title,
      description: normalized.description,
      bannerUrl: normalized.bannerUrl,
      clubId: normalized.clubId,
      updatedBy: actor.id,
      capacity: normalized.capacity,
      drlPoints: normalized.drlPoints,
      drlCategory: normalized.drlCategory,
      startAt: normalized.startAt,
      endAt: normalized.endAt,
      registrationDeadline: normalized.registrationDeadline,
      locationName: normalized.locationName,
      locationAddress: normalized.locationAddress,
      meetingUrl: normalized.meetingUrl,
      registrationUrl: normalized.registrationUrl,
    });

    if (!updated) {
      const latestRow = await findEventById(eventId);
      if (!latestRow) {
        throw new EventNotFoundError("This event was deleted by another user.");
      }
      const latestEvent = await this.getManagedEventById(actor, eventId);
      throw new ConcurrentEditError({
        latestEvent,
        updatedByName: latestEvent.updatedByName,
        updatedAt: latestEvent.updatedAt,
      });
    }

    await replaceEventTags(updated.id, resolvedTagIds);

    const bannerMediaId = extractInternalMediaAssetId(normalized.bannerUrl);
    if (bannerMediaId) {
      await attachMediaAssetsToEvent([bannerMediaId], updated.id, actor.id);
    }

    const scheduleOrVenueChanged =
      existing.publicationStatus === "published" &&
      (existing.startAt?.getTime() !== updated.startAt?.getTime() ||
        existing.endAt?.getTime() !== updated.endAt?.getTime() ||
        (existing.locationName ?? null) !== (updated.locationName ?? null) ||
        (existing.locationAddress ?? null) !== (updated.locationAddress ?? null) ||
        (existing.meetingUrl ?? null) !== (updated.meetingUrl ?? null));

    let affectedCalendarLinks = 0;
    if (scheduleOrVenueChanged) {
      affectedCalendarLinks = await syncBestEffortGoogleCalendarUpdates(
        updated,
        "patch",
      );
      await NotificationService.notifyClubEventUpdated({
        event: updated,
        club: null,
      }).catch((err) => {
        console.error("[EventManagementService] Update notification error:", err);
      });
    }

    await createEventAuditLog({
      eventId: updated.id,
      clubId: updated.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: updated.title,
      action: "updated",
      metadata: {
        scheduleOrVenueChanged,
        affectedCalendarLinks,
      },
    });

    return {
      event: await this.getManagedEventById(actor, updated.id),
      sideEffects: {
        scheduleOrVenueChanged,
        affectedCalendarLinks,
      },
    };
  },

  async publishManagedEvent(
    actor: ManagedEventActor,
    eventId: string,
    expectedUpdatedAtRaw?: string,
  ): Promise<OrganizerEventDetailDto> {
    const existing = await findEventById(eventId);
    if (!existing) {
      throw new EventNotFoundError("The requested event could not be found.");
    }
    await this.assertCanManageEvent(actor, existing);

    if (existing.publicationStatus === "published") {
      return this.getManagedEventById(actor, eventId);
    }
    if (existing.publicationStatus === "cancelled") {
      throw new EventStateError(
        "CANCELLED_EVENT_LOCKED",
        "Cancelled events cannot be published again.",
      );
    }

    const updatedClub = await this.assertCanManageClub(actor, existing.clubId, true);
    const existingTagsMap = await listTagsByEventIds([existing.id]);
    const existingTags = existingTagsMap.get(existing.id) ?? [];

    const validation = validateEventFormPayload(
      {
        title: existing.title,
        description: existing.description,
        bannerUrl: existing.bannerUrl,
        clubId: existing.clubId,
        format: deriveEventFormat(existing),
        startAt: existing.startAt?.toISOString(),
        endAt: existing.endAt?.toISOString(),
        registrationDeadline: existing.registrationDeadline?.toISOString() ?? null,
        locationName: existing.locationName,
        locationAddress: existing.locationAddress,
        meetingUrl: existing.meetingUrl,
        registrationUrl: existing.registrationUrl,
        capacity: existing.capacity,
        hasDrl:
          existingTags.some((t) => t.slug === "drl") ||
          Boolean(existing.drlCategory),
        drlCategory: existing.drlCategory,
        drlPoints: existing.drlPoints,
        tagIds: existingTags.map((t) => t.id),
      },
      { mode: "publish", requireClub: true },
    );

    if (!validation.valid) {
      throw new EventValidationError(
        "Complete all required fields before publishing.",
        validation.errors,
      );
    }

    const expectedUpdatedAt = expectedUpdatedAtRaw
      ? new Date(expectedUpdatedAtRaw)
      : existing.updatedAt;

    const updated = await updateEventWithVersion(eventId, expectedUpdatedAt, {
      publicationStatus: "published",
      publishedAt: new Date(),
      updatedBy: actor.id,
    });

    if (!updated) {
      const latestEvent = await this.getManagedEventById(actor, eventId);
      throw new ConcurrentEditError({
        latestEvent,
        updatedByName: latestEvent.updatedByName,
        updatedAt: latestEvent.updatedAt,
      });
    }

    await createEventAuditLog({
      eventId: updated.id,
      clubId: updated.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: updated.title,
      action: "published",
    });

    await NotificationService.notifyClubEventPublished({
      event: updated,
      club: updatedClub,
      tags: existingTags,
    }).catch((err) => {
      console.error("[EventManagementService] Publish notification error:", err);
    });

    return this.getManagedEventById(actor, updated.id);
  },

  async cancelManagedEvent(
    actor: ManagedEventActor,
    eventId: string,
    options: { reason?: string | null; requireReason?: boolean } = {},
  ): Promise<{
    event: OrganizerEventDetailDto;
    affectedCalendarLinks: number;
    emailDelivery: EmailDispatchSummary | null;
  }> {
    const existing = await findEventById(eventId);
    if (!existing) {
      throw new EventNotFoundError("The requested event could not be found.");
    }
    await this.assertCanManageEvent(actor, existing);

    if (existing.publicationStatus === "draft") {
      throw new EventStateError(
        "DRAFT_CANNOT_BE_CANCELLED",
        "Draft events are not published yet. Delete the draft instead.",
      );
    }
    if (existing.publicationStatus === "cancelled") {
      return {
        event: await this.getManagedEventById(actor, eventId),
        affectedCalendarLinks: 0,
        emailDelivery: null,
      };
    }

    const reason = options.reason?.trim() || null;
    if (options.requireReason && !reason) {
      throw new EventValidationError("A moderation reason is required.", {
        reason: "Enter a reason to notify the organizing club.",
      });
    }
    if (reason && reason.length > 500) {
      throw new EventValidationError("Reason must be 500 characters or fewer.", {
        reason: "Reason must be 500 characters or fewer.",
      });
    }

    const updated = await updateEvent(eventId, {
      publicationStatus: "cancelled",
      cancelledAt: new Date(),
      deletionReason: reason,
      updatedBy: actor.id,
    });
    if (!updated) {
      throw new EventNotFoundError("The requested event could not be found.");
    }

    const club = updated.clubId ? await findClubById(updated.clubId) : null;
    const affectedCalendarLinks = await syncBestEffortGoogleCalendarUpdates(
      updated,
      "delete",
    );

    await NotificationService.notifyClubEventCancelled({
      event: updated,
      club,
      reason,
    }).catch((err) => {
      console.error("[EventManagementService] Cancel notification error:", err);
    });

    let emailDelivery: EmailDispatchSummary | null = null;
    if (actor.role === "platform_admin" && reason) {
      emailDelivery = await NotificationService.notifyOrganizersOfAdminEventModeration({
        event: {
          id: updated.id,
          title: updated.title,
          clubId: updated.clubId,
          createdBy: updated.createdBy,
        },
        club,
        actor: { id: actor.id, fullName: actor.fullName },
        action: "cancelled",
        reason,
      }).catch((err) => {
        console.error("[EventManagementService] UC16 cancel email error:", err);
        return null;
      });
    }

    await createEventAuditLog({
      eventId: updated.id,
      clubId: updated.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: updated.title,
      action: "cancelled",
      reason,
      metadata: {
        affectedCalendarLinks,
        ...(emailDelivery ? { emailDelivery } : {}),
      },
    });

    return {
      event: await this.getManagedEventById(actor, updated.id),
      affectedCalendarLinks,
      emailDelivery,
    };
  },

  async deleteManagedEvent(
    actor: ManagedEventActor,
    eventId: string,
    options: { reason?: string | null; requireReason?: boolean } = {},
  ): Promise<{
    id: string;
    mode: "hard_deleted" | "soft_deleted";
    affectedCalendarLinks: number;
    emailDelivery: EmailDispatchSummary | null;
  }> {
    const existing = await findEventById(eventId);
    if (!existing) {
      throw new EventNotFoundError("The requested event could not be found.");
    }
    await this.assertCanManageEvent(actor, existing);

    const reason = options.reason?.trim() || null;
    if (options.requireReason && !reason) {
      throw new EventValidationError("A moderation reason is required.", {
        reason: "Enter a reason to notify the organizing club.",
      });
    }
    if (reason && reason.length > 500) {
      throw new EventValidationError("Reason must be 500 characters or fewer.", {
        reason: "Reason must be 500 characters or fewer.",
      });
    }

    const [club, affectedCalendarLinks, resourcesResult] = await Promise.all([
      existing.clubId ? findClubById(existing.clubId) : Promise.resolve(null),
      syncBestEffortGoogleCalendarUpdates(existing, "delete"),
      listEventResources({ eventId: existing.id, limit: 1 }),
    ]);

    const hardDeleteEligible =
      existing.publicationStatus === "draft" &&
      getEventLifecycleStatus(existing) !== "archived" &&
      resourcesResult.total === 0;

    if (hardDeleteEligible) {
      let emailDelivery: EmailDispatchSummary | null = null;
      if (actor.role === "platform_admin" && reason) {
        emailDelivery =
          await NotificationService.notifyOrganizersOfAdminEventModeration({
            event: {
              id: null,
              title: existing.title,
              clubId: existing.clubId,
              createdBy: existing.createdBy,
            },
            club,
            actor: { id: actor.id, fullName: actor.fullName },
            action: "removed",
            reason,
          }).catch((err) => {
            console.error("[EventManagementService] UC16 delete email error:", err);
            return null;
          });
      }

      await createEventAuditLog({
        eventId: null,
        clubId: existing.clubId,
        actorId: actor.id,
        actorRole: actor.role,
        actorNameSnapshot: actor.fullName,
        actorEmailSnapshot: actor.email,
        eventTitleSnapshot: existing.title,
        action: "hard_deleted",
        reason,
        metadata: {
          deletedEventId: existing.id,
          affectedCalendarLinks,
          ...(emailDelivery ? { emailDelivery } : {}),
        },
      });
      await hardDeleteEvent(existing.id);
      return {
        id: existing.id,
        mode: "hard_deleted",
        affectedCalendarLinks,
        emailDelivery,
      };
    }

    await updateEvent(existing.id, {
      deletedBy: actor.id,
      deletionReason: reason,
      updatedBy: actor.id,
    });
    await softDeleteEvent(existing.id);

    if (existing.publicationStatus === "published") {
      await NotificationService.notifyClubEventCancelled({
        event: existing,
        club,
        reason,
      }).catch((err) => {
        console.error("[EventManagementService] Soft delete alert error:", err);
      });
    }

    let emailDelivery: EmailDispatchSummary | null = null;
    if (actor.role === "platform_admin" && reason) {
      emailDelivery =
        await NotificationService.notifyOrganizersOfAdminEventModeration({
          event: {
            id: existing.id,
            title: existing.title,
            clubId: existing.clubId,
            createdBy: existing.createdBy,
          },
          club,
          actor: { id: actor.id, fullName: actor.fullName },
          action: "removed",
          reason,
        }).catch((err) => {
          console.error("[EventManagementService] UC16 delete email error:", err);
          return null;
        });
    }

    await createEventAuditLog({
      eventId: existing.id,
      clubId: existing.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: existing.title,
      action: "soft_deleted",
      reason,
      metadata: {
        previousStatus: existing.publicationStatus,
        affectedCalendarLinks,
        ...(emailDelivery ? { emailDelivery } : {}),
      },
    });

    return {
      id: existing.id,
      mode: "soft_deleted",
      affectedCalendarLinks,
      emailDelivery,
    };
  },

  async listEventResourcesForManager(
    actor: ManagedEventActor,
    eventId: string,
  ): Promise<EventResourceDto[]> {
    const event = await findEventById(eventId);
    if (!event) throw new EventNotFoundError("Event not found.");
    await this.assertCanManageEvent(actor, event);

    const res = await listEventResources({
      eventId,
      limit: 100,
      sortBy: "sortOrder",
      sortOrder: "asc",
    });

    return res.items.map((item) => ({
      id: item.id,
      resourceType: item.resourceType,
      title: item.title,
      url: item.url,
      description: item.description,
      sortOrder: item.sortOrder,
    }));
  },

  async addManagedEventResource(
    actor: ManagedEventActor,
    eventId: string,
    input: {
      resourceType?: string;
      title?: string;
      url?: string;
      description?: string | null;
    },
  ): Promise<EventResourceDto> {
    const event = await findEventById(eventId);
    if (!event) throw new EventNotFoundError("Event not found.");
    await this.assertCanManageEvent(actor, event);

    const check = validateEventResourceInput(input);
    if (!check.valid) {
      throw new EventValidationError(
        "Please fix the resource details.",
        check.errors,
      );
    }

    const existingList = await listEventResources({ eventId, limit: 100 });
    if (
      existingList.items.some(
        (r) =>
          r.resourceType === check.normalized.resourceType &&
          r.url === check.normalized.url,
      )
    ) {
      throw new EventValidationError("This resource has already been added.", {
        url: "A resource with this type and URL already exists on this event.",
      });
    }

    const created = await createEventResource({
      eventId,
      resourceType: check.normalized.resourceType,
      title: check.normalized.title,
      url: check.normalized.url,
      description: check.normalized.description,
      sortOrder: existingList.items.length,
      addedBy: actor.id,
    });

    const mediaId = extractInternalMediaAssetId(created.url);
    if (mediaId) {
      await attachMediaAssetsToEvent([mediaId], eventId, actor.id);
    }

    await updateEvent(eventId, { updatedBy: actor.id });
    await createEventAuditLog({
      eventId,
      clubId: event.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: event.title,
      action: "resources_updated",
      metadata: { addedResourceId: created.id, title: created.title },
    });

    return {
      id: created.id,
      resourceType: created.resourceType,
      title: created.title,
      url: created.url,
      description: created.description,
      sortOrder: created.sortOrder,
    };
  },

  async updateManagedEventResource(
    actor: ManagedEventActor,
    eventId: string,
    resourceId: string,
    input: {
      resourceType?: string;
      title?: string;
      url?: string;
      description?: string | null;
    },
  ): Promise<EventResourceDto> {
    const event = await findEventById(eventId);
    if (!event) throw new EventNotFoundError("Event not found.");
    await this.assertCanManageEvent(actor, event);

    const existing = await findEventResourceById(resourceId);
    if (!existing || existing.eventId !== eventId) {
      throw new EventNotFoundError("Resource not found.");
    }

    const check = validateEventResourceInput({
      resourceType: input.resourceType ?? existing.resourceType,
      title: input.title ?? existing.title,
      url: input.url ?? existing.url,
      description:
        input.description === undefined ? existing.description : input.description,
    });
    if (!check.valid) {
      throw new EventValidationError(
        "Please fix the resource details.",
        check.errors,
      );
    }

    const existingList = await listEventResources({ eventId, limit: 100 });
    if (
      existingList.items.some(
        (r) =>
          r.id !== resourceId &&
          r.resourceType === check.normalized.resourceType &&
          r.url === check.normalized.url,
      )
    ) {
      throw new EventValidationError("This resource has already been added.", {
        url: "A resource with this type and URL already exists on this event.",
      });
    }

    const updated = await updateEventResource(resourceId, {
      resourceType: check.normalized.resourceType,
      title: check.normalized.title,
      url: check.normalized.url,
      description: check.normalized.description,
    });
    if (!updated) throw new EventNotFoundError("Resource not found.");

    await updateEvent(eventId, { updatedBy: actor.id });
    await createEventAuditLog({
      eventId,
      clubId: event.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: event.title,
      action: "resources_updated",
      metadata: { updatedResourceId: updated.id, title: updated.title },
    });

    return {
      id: updated.id,
      resourceType: updated.resourceType,
      title: updated.title,
      url: updated.url,
      description: updated.description,
      sortOrder: updated.sortOrder,
    };
  },

  async removeManagedEventResource(
    actor: ManagedEventActor,
    eventId: string,
    resourceId: string,
  ): Promise<void> {
    const event = await findEventById(eventId);
    if (!event) throw new EventNotFoundError("Event not found.");
    await this.assertCanManageEvent(actor, event);

    const resource = await findEventResourceById(resourceId);
    if (!resource || resource.eventId !== eventId) {
      throw new EventNotFoundError("Resource not found.");
    }

    await hardDeleteEventResource(resourceId);

    const mediaId = extractInternalMediaAssetId(resource.url);
    if (mediaId) {
      await deleteMediaAsset(mediaId).catch(() => undefined);
    }

    await updateEvent(eventId, { updatedBy: actor.id });
    await createEventAuditLog({
      eventId,
      clubId: event.clubId,
      actorId: actor.id,
      actorRole: actor.role,
      actorNameSnapshot: actor.fullName,
      actorEmailSnapshot: actor.email,
      eventTitleSnapshot: event.title,
      action: "resources_updated",
      metadata: { removedResourceTitle: resource.title },
    });
  },

  async listManagedEventRegistrants(
    actor: ManagedEventActor,
    eventId: string,
    params: { search?: string; page?: number; limit?: number } = {},
  ) {
    const event = await findEventById(eventId);
    if (!event) throw new EventNotFoundError("Event not found.");
    await this.assertCanManageEvent(actor, event);

    const result = await listEventRegistrants(eventId, params);
    const items: EventRegistrantDto[] = result.items.map((row) => ({
      registrationId: row.registrationId,
      userId: row.userId,
      fullName: row.fullName,
      email: row.email,
      studentId: row.studentId,
      faculty: row.faculty,
      registeredAt: row.registeredAt.toISOString(),
      calendarSyncStatus: row.calendarSyncStatus,
    }));

    return {
      data: items,
      meta: {
        total: result.total,
        page: result.page,
        limit: result.limit,
        totalPages: result.totalPages,
      },
    };
  },

  async exportManagedEventRegistrantsCsv(
    actor: ManagedEventActor,
    eventId: string,
    search?: string,
  ): Promise<{ filename: string; csv: string }> {
    const event = await findEventById(eventId);
    if (!event) throw new EventNotFoundError("Event not found.");
    await this.assertCanManageEvent(actor, event);

    const result = await listEventRegistrants(eventId, {
      search,
      page: 1,
      limit: 5000,
    });

    const header = [
      "Student ID",
      "Full Name",
      "Email",
      "Faculty",
      "Registered At (GMT+7)",
      "Google Calendar Sync",
    ].join(",");

    const formatter = new Intl.DateTimeFormat("sv-SE", {
      timeZone: "Asia/Ho_Chi_Minh",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
    });

    const lines = result.items.map((row) =>
      [
        escapeCsvCell(row.studentId ?? ""),
        escapeCsvCell(row.fullName),
        escapeCsvCell(row.email),
        escapeCsvCell(row.faculty ?? ""),
        escapeCsvCell(formatter.format(row.registeredAt)),
        escapeCsvCell(row.calendarSyncStatus ?? "not_synced"),
      ].join(","),
    );

    const safeSlug = event.slug.replace(/[^a-z0-9-]/gi, "-");
    return {
      filename: `registrants-${safeSlug}.csv`,
      csv: [header, ...lines].join("\r\n"),
    };
  },
};
