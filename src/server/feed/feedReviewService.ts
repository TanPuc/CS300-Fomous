import "server-only";

import { and, desc, eq, ilike, isNull, or } from "drizzle-orm";
import {
  clubs,
  countPendingFeedEvents,
  countFeedReviewBuckets,
  eventAuditLogs,
  events,
  eventTags,
  feedExtractedEvents,
  findClubById,
  findEventById,
  findEventBySlug,
  findFeedExtractedEventById,
  findQueueNeighbors,
  findTagBySlug,
  listClubs,
  listFeedExtractedEventsWithPosts,
  listTags,
  updateFeedExtractedEvent,
  type FeedExtractedEvent,
  type FeedPost,
  type FeedQueueBucketFilter,
  type FeedQueueSortKey,
  type Tag,
  type UserRole,
} from "@/database";
import { escapeLike } from "@/database/repositories/types";
import { isDrlSubcategoryCode, type DrlSubcategoryCode } from "@/lib/events/drl";
import type { EventTagDto, ManagedClubOption } from "@/lib/events/types";
import { slugifyEventTitle } from "@/lib/events/validation";
import type {
  FeedDuplicateHintDto,
  FeedQueueItemDto,
  FeedQueueResponse,
  FeedReviewDetailDto,
  FeedReviewEditPayload,
} from "@/lib/feed/types";
import {
  evaluateFeedReadiness,
  sanitizeEditablePayload,
} from "@/lib/feed/validation";
import { db } from "@/server/db";
import { NotificationService } from "@/server/notifications/notificationService";

export interface FeedActor {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
}

export class FeedNotFoundError extends Error {
  readonly code = "FEED_ITEM_NOT_FOUND";
  constructor(message = "Extracted event candidate was not found.") {
    super(message);
    this.name = "FeedNotFoundError";
  }
}

export class FeedValidationError extends Error {
  readonly code = "VALIDATION_ERROR";
  readonly fieldErrors: Record<string, string>;
  constructor(message: string, fieldErrors: Record<string, string> = {}) {
    super(message);
    this.name = "FeedValidationError";
    this.fieldErrors = fieldErrors;
  }
}

export class FeedStateError extends Error {
  readonly code: string;
  constructor(code: string, message: string) {
    super(message);
    this.name = "FeedStateError";
    this.code = code;
  }
}

function toTagDto(tag: Tag): EventTagDto {
  return {
    id: tag.id,
    name: tag.name,
    slug: tag.slug,
    color: tag.color,
  };
}

function toQueueItemDto(
  extracted: FeedExtractedEvent,
  post: FeedPost,
): FeedQueueItemDto {
  const readiness = evaluateFeedReadiness({
    isEvent: extracted.isEvent,
    title: extracted.title,
    bannerUrl: extracted.bannerUrl,
    startAt: extracted.startAt,
    endAt: extracted.endAt,
    registrationDeadline: extracted.registrationDeadline,
    meetingUrl: extracted.meetingUrl,
    registrationUrl: extracted.registrationUrl,
    capacity: extracted.capacity,
    drlCategory: extracted.drlCategory,
    drlPoints: extracted.drlPoints,
  });

  return {
    id: extracted.id,
    postUrl: extracted.postUrl,
    sourceSite: post.sourceSite,
    isEvent: extracted.isEvent,
    eventType: extracted.eventType,
    llmReason: extracted.llmReason,
    title: extracted.title,
    rawTitle: post.title,
    bannerUrl: extracted.bannerUrl,
    startAt: extracted.startAt ? extracted.startAt.toISOString() : null,
    endAt: extracted.endAt ? extracted.endAt.toISOString() : null,
    registrationDeadline: extracted.registrationDeadline
      ? extracted.registrationDeadline.toISOString()
      : null,
    locationName: extracted.locationName,
    clubId: extracted.clubId,
    extractedTags: extracted.extractedTags ?? [],
    imageCount: post.imageUrls?.length ?? 0,
    linkCount: post.outboundLinks?.length ?? 0,
    reviewStatus: extracted.reviewStatus,
    reviewNote: extracted.reviewNote,
    publishedEventId: extracted.publishedEventId,
    editedAt: extracted.editedAt ? extracted.editedAt.toISOString() : null,
    reviewedAt: extracted.reviewedAt ? extracted.reviewedAt.toISOString() : null,
    createdAt: extracted.createdAt.toISOString(),
    publishedAt: post.publishedAt ? post.publishedAt.toISOString() : null,
    readiness,
  };
}

function parseOptionalDate(value: string | null | undefined): Date | null {
  if (!value || !value.trim()) return null;
  const parsed = new Date(value.trim());
  if (Number.isNaN(parsed.getTime())) {
    throw new FeedValidationError("Invalid date format.");
  }
  return parsed;
}

function normalizeTagSuggestions(
  extractedTags: string[],
  postTags: string[],
  activeTags: Tag[],
): string[] {
  const candidates = new Set(
    [...extractedTags, ...postTags]
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean),
  );
  if (candidates.size === 0) return [];
  const matched: string[] = [];
  for (const tag of activeTags) {
    const slug = tag.slug.toLowerCase();
    const name = tag.name.toLowerCase();
    if (candidates.has(slug) || candidates.has(name)) {
      matched.push(tag.id);
    }
  }
  return matched;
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

async function findPotentialDuplicates(
  title: string | null,
  excludeEventId: string | null,
): Promise<FeedDuplicateHintDto[]> {
  const cleanTitle = (title ?? "").trim();
  if (cleanTitle.length < 4) return [];

  const tokens = cleanTitle
    .split(/\s+/)
    .filter((w) => w.length >= 4)
    .slice(0, 3);

  const conditions = [ilike(events.title, `%${escapeLike(cleanTitle.slice(0, 40))}%`)];
  if (tokens.length >= 2) {
    conditions.push(
      and(
        ilike(events.title, `%${escapeLike(tokens[0])}%`),
        ilike(events.title, `%${escapeLike(tokens[1])}%`),
      )!,
    );
  }

  const rows = await db
    .select({
      id: events.id,
      slug: events.slug,
      title: events.title,
      startAt: events.startAt,
      publicationStatus: events.publicationStatus,
    })
    .from(events)
    .where(and(isNull(events.deletedAt), or(...conditions)))
    .orderBy(desc(events.startAt))
    .limit(5);

  return rows
    .filter((row) => row.id !== excludeEventId)
    .map((row) => ({
      id: row.id,
      slug: row.slug,
      title: row.title,
      startAt: row.startAt?.toISOString() ?? null,
      publicationStatus: row.publicationStatus,
    }));
}

export const FeedReviewService = {
  async getPendingCount(): Promise<number> {
    return countPendingFeedEvents();
  },

  async listQueue(params: {
    status?: FeedQueueBucketFilter;
    sourceSite?: string;
    search?: string;
    sort?: FeedQueueSortKey;
    page?: number;
    limit?: number;
  }): Promise<FeedQueueResponse> {
    const [pageResult, counts] = await Promise.all([
      listFeedExtractedEventsWithPosts({
        status: params.status ?? "pending",
        sourceSite: params.sourceSite,
        search: params.search,
        sort: params.sort ?? "newest",
        page: params.page ?? 1,
        limit: params.limit ?? 15,
      }),
      countFeedReviewBuckets(params.sourceSite),
    ]);

    return {
      data: pageResult.items.map(({ extracted, post }) =>
        toQueueItemDto(extracted, post),
      ),
      counts,
      meta: {
        total: pageResult.total,
        page: pageResult.page,
        limit: pageResult.limit,
        totalPages: pageResult.totalPages,
      },
    };
  },

  async getReviewDetail(
    id: string,
    queueContext: {
      status?: FeedQueueBucketFilter;
      sourceSite?: string;
      search?: string;
      sort?: FeedQueueSortKey;
    } = {},
  ): Promise<FeedReviewDetailDto> {
    const row = await findFeedExtractedEventById(id);
    if (!row) {
      throw new FeedNotFoundError();
    }

    const { extracted, post } = row;
    const [clubsResult, tagsResult, neighbors, duplicates, publishedEvent] =
      await Promise.all([
        listClubs({ status: "verified", limit: 100, sortBy: "name", sortOrder: "asc" }),
        listTags({ isActive: true, limit: 100, sortBy: "name", sortOrder: "asc" }),
        findQueueNeighbors(id, {
          status: queueContext.status ?? "pending",
          sourceSite: queueContext.sourceSite,
          search: queueContext.search,
          sort: queueContext.sort ?? "newest",
        }),
        findPotentialDuplicates(
          extracted.title ?? post.title,
          extracted.publishedEventId,
        ),
        extracted.publishedEventId
          ? findEventById(extracted.publishedEventId)
          : Promise.resolve(null),
      ]);

    const verifiedClubs: ManagedClubOption[] = clubsResult.items.map((c) => ({
      id: c.id,
      name: c.name,
      slug: c.slug,
      status: c.status,
      statusReason: c.statusReason ?? null,
      logoUrl: c.logoUrl,
    }));

    const activeTags = tagsResult.items;
    const suggestedTagIds = normalizeTagSuggestions(
      extracted.extractedTags ?? [],
      post.tags ?? [],
      activeTags,
    );

    const readiness = evaluateFeedReadiness({
      isEvent: extracted.isEvent,
      title: extracted.title,
      bannerUrl: extracted.bannerUrl,
      startAt: extracted.startAt,
      endAt: extracted.endAt,
      registrationDeadline: extracted.registrationDeadline,
      meetingUrl: extracted.meetingUrl,
      registrationUrl: extracted.registrationUrl,
      capacity: extracted.capacity,
      drlCategory: extracted.drlCategory,
      drlPoints: extracted.drlPoints,
    });

    return {
      id: extracted.id,
      postUrl: extracted.postUrl,
      contentHash: extracted.contentHash,
      promptVersion: extracted.promptVersion,
      isEvent: extracted.isEvent,
      llmReason: extracted.llmReason,
      eventType: extracted.eventType,
      title: extracted.title,
      description: extracted.description,
      bannerUrl: extracted.bannerUrl,
      startAt: extracted.startAt ? extracted.startAt.toISOString() : null,
      endAt: extracted.endAt ? extracted.endAt.toISOString() : null,
      registrationDeadline: extracted.registrationDeadline
        ? extracted.registrationDeadline.toISOString()
        : null,
      locationName: extracted.locationName,
      locationAddress: extracted.locationAddress,
      meetingUrl: extracted.meetingUrl,
      registrationUrl: extracted.registrationUrl,
      extractedTags: extracted.extractedTags ?? [],
      clubId: extracted.clubId,
      tagIds: extracted.tagIds ?? [],
      suggestedTagIds,
      capacity: extracted.capacity,
      drlPoints: extracted.drlPoints,
      drlCategory: isDrlSubcategoryCode(extracted.drlCategory)
        ? (extracted.drlCategory as DrlSubcategoryCode)
        : null,
      reviewStatus: extracted.reviewStatus,
      reviewedBy: extracted.reviewedBy,
      reviewedAt: extracted.reviewedAt ? extracted.reviewedAt.toISOString() : null,
      reviewNote: extracted.reviewNote,
      publishedEventId: extracted.publishedEventId,
      publishedEventSlug: publishedEvent?.slug ?? null,
      publishedEventStatus: publishedEvent?.publicationStatus ?? null,
      editedBy: extracted.editedBy,
      editedAt: extracted.editedAt ? extracted.editedAt.toISOString() : null,
      createdAt: extracted.createdAt.toISOString(),
      updatedAt: extracted.updatedAt.toISOString(),
      rawPost: {
        url: post.url,
        sourceSite: post.sourceSite,
        title: post.title,
        publishedRaw: post.publishedRaw,
        publishedAt: post.publishedAt ? post.publishedAt.toISOString() : null,
        bodyText: post.bodyText,
        bodyHtml: post.bodyHtml,
        imageUrls: post.imageUrls ?? [],
        outboundLinks: post.outboundLinks ?? [],
        sourceNote: post.sourceNote,
        tags: post.tags ?? [],
        sitemapLastmod: post.sitemapLastmod,
        contentHash: post.contentHash,
        fetchedAt: post.fetchedAt.toISOString(),
      },
      readiness,
      duplicates,
      neighbors,
      clubs: verifiedClubs,
      tags: activeTags.map(toTagDto),
    };
  },

  async saveEdits(
    id: string,
    actor: FeedActor,
    payload: FeedReviewEditPayload,
  ): Promise<FeedReviewDetailDto> {
    const existing = await findFeedExtractedEventById(id);
    if (!existing) {
      throw new FeedNotFoundError();
    }
    if (existing.extracted.reviewStatus === "approved") {
      throw new FeedStateError(
        "ALREADY_APPROVED",
        "Approved feed items are locked. Edit the created event in Event Moderation instead.",
      );
    }

    const check = sanitizeEditablePayload(payload);
    if (!check.valid) {
      throw new FeedValidationError(
        "Fix the highlighted fields before saving.",
        check.errors,
      );
    }

    if (payload.clubId) {
      const club = await findClubById(payload.clubId);
      if (!club || club.deletedAt || club.status !== "verified") {
        throw new FeedValidationError("Invalid club selected.", {
          clubId: "Select a verified, active club.",
        });
      }
    }

    const patch: Record<string, unknown> = {
      editedBy: actor.id,
      editedAt: new Date(),
    };

    if (payload.isEvent !== undefined) patch.isEvent = Boolean(payload.isEvent);
    if (payload.eventType !== undefined) {
      patch.eventType = payload.eventType?.trim() || null;
    }
    if (payload.title !== undefined) {
      patch.title = payload.title?.trim() || null;
    }
    if (payload.description !== undefined) {
      patch.description = payload.description?.trim() || null;
    }
    if (payload.bannerUrl !== undefined) {
      patch.bannerUrl = payload.bannerUrl?.trim() || null;
    }
    if (payload.startAt !== undefined) {
      patch.startAt = parseOptionalDate(payload.startAt);
    }
    if (payload.endAt !== undefined) {
      patch.endAt = parseOptionalDate(payload.endAt);
    }
    if (payload.registrationDeadline !== undefined) {
      patch.registrationDeadline = parseOptionalDate(payload.registrationDeadline);
    }
    if (payload.locationName !== undefined) {
      patch.locationName = payload.locationName?.trim() || null;
    }
    if (payload.locationAddress !== undefined) {
      patch.locationAddress = payload.locationAddress?.trim() || null;
    }
    if (payload.meetingUrl !== undefined) {
      patch.meetingUrl = payload.meetingUrl?.trim() || null;
    }
    if (payload.registrationUrl !== undefined) {
      patch.registrationUrl = payload.registrationUrl?.trim() || null;
    }
    if (payload.clubId !== undefined) {
      patch.clubId = payload.clubId?.trim() || null;
    }
    if (payload.tagIds !== undefined) {
      patch.tagIds = Array.from(
        new Set(payload.tagIds.map((t) => t.trim()).filter(Boolean)),
      );
    }
    if (payload.capacity !== undefined) {
      patch.capacity =
        payload.capacity !== null && String(payload.capacity).trim() !== ""
          ? Number(payload.capacity)
          : null;
    }
    if (payload.drlCategory !== undefined) {
      patch.drlCategory = payload.drlCategory?.trim() || null;
    }
    if (payload.drlPoints !== undefined) {
      patch.drlPoints =
        payload.drlPoints !== null && String(payload.drlPoints).trim() !== ""
          ? Number(payload.drlPoints)
          : null;
    }

    await updateFeedExtractedEvent(id, patch);
    return this.getReviewDetail(id);
  },

  async approveItem(
    id: string,
    actor: FeedActor,
    options: { mode: "publish" | "draft"; edits?: FeedReviewEditPayload },
  ): Promise<{ detail: FeedReviewDetailDto; eventId: string; eventSlug: string }> {
    const existing = await findFeedExtractedEventById(id);
    if (!existing) {
      throw new FeedNotFoundError();
    }
    if (existing.extracted.reviewStatus === "approved") {
      throw new FeedStateError(
        "ALREADY_APPROVED",
        "This extracted item has already been approved.",
      );
    }

    const base = existing.extracted;
    const edits = options.edits ?? {};

    const mergedIsEvent =
      edits.isEvent !== undefined ? Boolean(edits.isEvent) : base.isEvent;
    const mergedTitle =
      edits.title !== undefined
        ? edits.title?.trim() || null
        : base.title?.trim() || null;
    const mergedDescription =
      edits.description !== undefined
        ? edits.description?.trim() || null
        : base.description?.trim() || null;
    const mergedBannerUrl =
      edits.bannerUrl !== undefined
        ? edits.bannerUrl?.trim() || null
        : base.bannerUrl?.trim() || null;
    const mergedStartAt =
      edits.startAt !== undefined
        ? parseOptionalDate(edits.startAt)
        : base.startAt;
    const mergedEndAt =
      edits.endAt !== undefined ? parseOptionalDate(edits.endAt) : base.endAt;
    const mergedDeadline =
      edits.registrationDeadline !== undefined
        ? parseOptionalDate(edits.registrationDeadline)
        : base.registrationDeadline;
    const mergedLocationName =
      edits.locationName !== undefined
        ? edits.locationName?.trim() || null
        : base.locationName?.trim() || null;
    const mergedLocationAddress =
      edits.locationAddress !== undefined
        ? edits.locationAddress?.trim() || null
        : base.locationAddress?.trim() || null;
    const mergedMeetingUrl =
      edits.meetingUrl !== undefined
        ? edits.meetingUrl?.trim() || null
        : base.meetingUrl?.trim() || null;
    const mergedRegistrationUrl =
      edits.registrationUrl !== undefined
        ? edits.registrationUrl?.trim() || null
        : base.registrationUrl?.trim() || null;
    const mergedClubId =
      edits.clubId !== undefined ? edits.clubId?.trim() || null : base.clubId;
    const mergedTagIds: string[] =
      edits.tagIds !== undefined
        ? Array.from(new Set(edits.tagIds.map((t) => t.trim()).filter(Boolean)))
        : (base.tagIds ?? []).filter((t): t is string => typeof t === "string");
    const mergedCapacity =
      edits.capacity !== undefined
        ? edits.capacity !== null && String(edits.capacity).trim() !== ""
          ? Number(edits.capacity)
          : null
        : base.capacity;
    const mergedDrlCategory =
      edits.drlCategory !== undefined
        ? edits.drlCategory?.trim() || null
        : base.drlCategory;
    const mergedDrlPoints =
      edits.drlPoints !== undefined
        ? edits.drlPoints !== null && String(edits.drlPoints).trim() !== ""
          ? Number(edits.drlPoints)
          : null
        : base.drlPoints;

    const readiness = evaluateFeedReadiness({
      isEvent: mergedIsEvent,
      title: mergedTitle,
      bannerUrl: mergedBannerUrl,
      startAt: mergedStartAt,
      endAt: mergedEndAt,
      registrationDeadline: mergedDeadline,
      meetingUrl: mergedMeetingUrl,
      registrationUrl: mergedRegistrationUrl,
      capacity: mergedCapacity,
      drlCategory: mergedDrlCategory,
      drlPoints: mergedDrlPoints,
    });

    if (!readiness.isReady || !mergedTitle || !mergedStartAt || !mergedEndAt) {
      throw new FeedValidationError(
        readiness.issues[0]?.message ?? "Event fields are incomplete.",
        readiness.fieldErrors,
      );
    }

    let clubRecord: typeof clubs.$inferSelect | null = null;
    if (mergedClubId) {
      clubRecord = await findClubById(mergedClubId);
      if (!clubRecord || clubRecord.deletedAt || clubRecord.status !== "verified") {
        throw new FeedValidationError("Selected host club is not verified.", {
          clubId: "Select a verified, active club or use HCMUS Campus.",
        });
      }
    }

    const drlTag = await findTagBySlug("drl");
    const resolvedTagSet = new Set<string>(mergedTagIds);
    if (drlTag && (mergedDrlCategory || mergedDrlPoints)) {
      resolvedTagSet.add(drlTag.id);
    }
    const finalTagIds: string[] = Array.from(resolvedTagSet);

    const slug = await resolveUniqueEventSlug(mergedTitle);
    const now = new Date();
    const isPublish = options.mode === "publish";

    const createdEvent = await db.transaction(async (tx) => {
      const [inserted] = await tx
        .insert(events)
        .values({
          slug,
          title: mergedTitle,
          description: mergedDescription,
          bannerUrl: mergedBannerUrl,
          clubId: mergedClubId,
          createdBy: actor.id,
          updatedBy: actor.id,
          capacity: mergedCapacity,
          drlPoints: mergedDrlPoints,
          drlCategory: mergedDrlCategory,
          startAt: mergedStartAt,
          endAt: mergedEndAt,
          registrationDeadline: mergedDeadline,
          locationName: mergedLocationName,
          locationAddress: mergedLocationAddress,
          meetingUrl: mergedMeetingUrl,
          registrationUrl: mergedRegistrationUrl,
          publicationStatus: isPublish ? "published" : "draft",
          publishedAt: isPublish ? now : null,
        })
        .returning();

      if (finalTagIds.length > 0) {
        await tx
          .insert(eventTags)
          .values(finalTagIds.map((tagId) => ({ eventId: inserted.id, tagId })))
          .onConflictDoNothing();
      }

      await tx.insert(eventAuditLogs).values({
        eventId: inserted.id,
        clubId: mergedClubId,
        actorId: actor.id,
        actorRole: actor.role,
        actorNameSnapshot: actor.fullName,
        actorEmailSnapshot: actor.email,
        eventTitleSnapshot: mergedTitle,
        action: isPublish ? "published" : "created",
        metadata: {
          source: "feed_extraction",
          extractedEventId: id,
          postUrl: base.postUrl,
          sourceSite: existing.post.sourceSite,
        },
      });

      await tx
        .update(feedExtractedEvents)
        .set({
          isEvent: true,
          title: mergedTitle,
          description: mergedDescription,
          bannerUrl: mergedBannerUrl,
          startAt: mergedStartAt,
          endAt: mergedEndAt,
          registrationDeadline: mergedDeadline,
          locationName: mergedLocationName,
          locationAddress: mergedLocationAddress,
          meetingUrl: mergedMeetingUrl,
          registrationUrl: mergedRegistrationUrl,
          clubId: mergedClubId,
          tagIds: finalTagIds,
          capacity: mergedCapacity,
          drlPoints: mergedDrlPoints,
          drlCategory: mergedDrlCategory,
          reviewStatus: "approved",
          reviewedBy: actor.id,
          reviewedAt: now,
          reviewNote: null,
          publishedEventId: inserted.id,
          editedBy: actor.id,
          editedAt: now,
        })
        .where(eq(feedExtractedEvents.id, id));

      return inserted;
    });

    if (isPublish && mergedClubId) {
      try {
        const allTags = await listTags({ isActive: true, limit: 100 });
        const appliedTags = allTags.items.filter((t) =>
          finalTagIds.includes(t.id),
        );
        await NotificationService.notifyClubEventPublished({
          event: createdEvent,
          club: clubRecord,
          tags: appliedTags,
        });
      } catch (err) {
        console.error("[FeedReviewService] Publish notification error:", err);
      }
    }

    const detail = await this.getReviewDetail(id);
    return { detail, eventId: createdEvent.id, eventSlug: createdEvent.slug };
  },

  async rejectItem(
    id: string,
    actor: FeedActor,
    reason?: string | null,
  ): Promise<FeedReviewDetailDto> {
    const existing = await findFeedExtractedEventById(id);
    if (!existing) {
      throw new FeedNotFoundError();
    }
    if (existing.extracted.reviewStatus === "approved") {
      throw new FeedStateError(
        "ALREADY_APPROVED",
        "Approved feed items cannot be disapproved.",
      );
    }

    const cleanNote = reason?.trim() || null;
    if (cleanNote && cleanNote.length > 500) {
      throw new FeedValidationError("Rejection note must be 500 characters or fewer.", {
        reason: "Rejection note must be 500 characters or fewer.",
      });
    }

    await updateFeedExtractedEvent(id, {
      reviewStatus: "rejected",
      reviewedBy: actor.id,
      reviewedAt: new Date(),
      reviewNote: cleanNote,
    });

    return this.getReviewDetail(id);
  },

  async restoreItem(id: string, actor: FeedActor): Promise<FeedReviewDetailDto> {
    const existing = await findFeedExtractedEventById(id);
    if (!existing) {
      throw new FeedNotFoundError();
    }
    if (existing.extracted.reviewStatus === "approved") {
      throw new FeedStateError(
        "ALREADY_APPROVED",
        "Approved feed items cannot be restored to pending.",
      );
    }

    await updateFeedExtractedEvent(id, {
      reviewStatus: "pending",
      reviewedBy: actor.id,
      reviewedAt: new Date(),
      reviewNote: null,
    });

    return this.getReviewDetail(id);
  },
};
