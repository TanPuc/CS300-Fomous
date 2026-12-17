import { and, asc, count, eq, inArray, isNull, sql, type SQL } from "drizzle-orm";
import {
  buildPaginated,
  clubs,
  countFollowersByTagIds,
  countMembersByClubIds,
  countSubscribersByClubIds,
  escapeLike,
  events,
  eventTags,
  findClubById,
  findClubBySlug,
  listClubCategories,
  listTags,
  listUserClubSubscriptions,
  listUserTagSubscriptions,
  normalizePagination,
  type Club,
} from "@/database";
import { db } from "@/server/db";
import { DatabaseUnAccessibleError } from "@/server/error";
import { EventService, isUuid } from "@/server/event/eventService";
import type {
  ClubDirectoryItemDto,
  ClubDirectoryResponse,
  ClubProfilePageData,
  SubscriptionStateDto,
  TagDirectoryItemDto,
} from "@/types/subscription";

export function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === "http:" || parsed.protocol === "https:") {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

interface ClubEventCounts {
  upcoming: number;
  happeningNow: number;
  past: number;
  total: number;
}

async function countPublishedEventsByClubIds(
  clubIds: string[],
): Promise<Map<string, ClubEventCounts>> {
  const result = new Map<string, ClubEventCounts>();
  if (clubIds.length === 0) return result;

  const now = new Date();
  const rows = await db
    .select({
      clubId: events.clubId,
      upcoming: sql<number>`count(*) filter (where ${events.startAt} > ${now})::int`,
      happeningNow: sql<number>`count(*) filter (where ${events.startAt} <= ${now} and ${events.endAt} > ${now})::int`,
      past: sql<number>`count(*) filter (where ${events.endAt} <= ${now})::int`,
      total: count(),
    })
    .from(events)
    .where(
      and(
        inArray(events.clubId, clubIds),
        eq(events.publicationStatus, "published"),
        isNull(events.deletedAt),
      ),
    )
    .groupBy(events.clubId);

  for (const row of rows) {
    if (!row.clubId) continue;
    result.set(row.clubId, {
      upcoming: Number(row.upcoming ?? 0),
      happeningNow: Number(row.happeningNow ?? 0),
      past: Number(row.past ?? 0),
      total: Number(row.total ?? 0),
    });
  }
  return result;
}

async function countPublishedEventsByTagIds(
  tagIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (tagIds.length === 0) return result;

  const rows = await db
    .select({
      tagId: eventTags.tagId,
      value: count(),
    })
    .from(eventTags)
    .innerJoin(events, eq(eventTags.eventId, events.id))
    .where(
      and(
        inArray(eventTags.tagId, tagIds),
        eq(events.publicationStatus, "published"),
        isNull(events.deletedAt),
      ),
    )
    .groupBy(eventTags.tagId);

  for (const row of rows) {
    result.set(row.tagId, Number(row.value));
  }
  return result;
}

function toClubDirectoryItem(
  club: Club,
  counts: {
    subscriberCount: number;
    memberCount: number;
    events: ClubEventCounts;
  },
  subscription: { notifyEmail: boolean } | undefined,
): ClubDirectoryItemDto {
  return {
    id: club.id,
    name: club.name,
    slug: club.slug,
    category: club.category ?? null,
    description: club.description,
    logoUrl: safeHttpUrl(club.logoUrl),
    websiteUrl: safeHttpUrl(club.websiteUrl),
    socialUrl: safeHttpUrl(club.feedSource),
    contactEmail: club.contactEmail,
    verifiedAt: club.verifiedAt ? club.verifiedAt.toISOString() : null,
    subscriberCount: counts.subscriberCount,
    memberCount: counts.memberCount,
    upcomingEventCount: counts.events.upcoming,
    totalEventCount: counts.events.total,
    isSubscribed: Boolean(subscription),
    notifyEmail: subscription?.notifyEmail ?? true,
  };
}

export async function listClubDirectory(params: {
  search?: string;
  category?: string;
  subscribedOnly?: boolean;
  viewerUserId?: string;
  page?: number;
  limit?: number;
} = {}): Promise<ClubDirectoryResponse> {
  try {
    const { page, limit, offset } = normalizePagination({
      page: params.page,
      limit: params.limit ?? 24,
    });

    const [categories, userSubs] = await Promise.all([
      listClubCategories(),
      params.viewerUserId
        ? listUserClubSubscriptions(params.viewerUserId)
        : Promise.resolve([]),
    ]);

    const subMap = new Map(
      userSubs.map((sub) => [sub.clubId, { notifyEmail: sub.notifyEmail }]),
    );

    if (params.subscribedOnly && (!params.viewerUserId || subMap.size === 0)) {
      return {
        data: [],
        meta: {
          total: 0,
          page,
          limit,
          totalPages: 0,
          categories,
        },
      };
    }

    const conditions: SQL[] = [
      eq(clubs.status, "verified"),
      isNull(clubs.deletedAt),
    ];

    const trimmedSearch = params.search?.trim();
    if (trimmedSearch) {
      const pattern = `%${escapeLike(trimmedSearch)}%`;
      conditions.push(
        sql`(${clubs.name} ILIKE ${pattern} OR ${clubs.slug} ILIKE ${pattern} OR ${clubs.description} ILIKE ${pattern})`,
      );
    }

    const trimmedCategory = params.category?.trim();
    if (trimmedCategory && trimmedCategory !== "all") {
      conditions.push(eq(clubs.category, trimmedCategory));
    }

    if (params.subscribedOnly) {
      conditions.push(inArray(clubs.id, Array.from(subMap.keys())));
    }

    const where = and(...conditions);

    const [rows, [totalRow]] = await Promise.all([
      db
        .select()
        .from(clubs)
        .where(where)
        .orderBy(asc(clubs.name))
        .limit(limit)
        .offset(offset),
      db.select({ value: count() }).from(clubs).where(where),
    ]);

    const clubIds = rows.map((club) => club.id);
    const [subscriberCounts, memberCounts, eventCounts] = await Promise.all([
      countSubscribersByClubIds(clubIds),
      countMembersByClubIds(clubIds),
      countPublishedEventsByClubIds(clubIds),
    ]);

    const paginated = buildPaginated(rows, Number(totalRow?.value ?? 0), page, limit);
    const data = paginated.items.map((club) =>
      toClubDirectoryItem(
        club,
        {
          subscriberCount: subscriberCounts.get(club.id) ?? 0,
          memberCount: memberCounts.get(club.id) ?? 0,
          events: eventCounts.get(club.id) ?? {
            upcoming: 0,
            happeningNow: 0,
            past: 0,
            total: 0,
          },
        },
        subMap.get(club.id),
      ),
    );

    return {
      data,
      meta: {
        total: paginated.total,
        page: paginated.page,
        limit: paginated.limit,
        totalPages: paginated.totalPages,
        categories,
      },
    };
  } catch (err) {
    throw new DatabaseUnAccessibleError(
      err instanceof Error ? err.message : "Database query failed",
    );
  }
}

export async function getPublicClubProfile(
  idOrSlug: string,
  viewerUserId?: string,
): Promise<ClubProfilePageData | null> {
  try {
    const club = isUuid(idOrSlug)
      ? await findClubById(idOrSlug)
      : await findClubBySlug(idOrSlug);

    if (!club || club.status !== "verified") {
      return null;
    }

    const [
      subscriberCounts,
      memberCounts,
      eventCounts,
      userSubs,
      upcomingRes,
      happeningNowRes,
      pastRes,
    ] = await Promise.all([
      countSubscribersByClubIds([club.id]),
      countMembersByClubIds([club.id]),
      countPublishedEventsByClubIds([club.id]),
      viewerUserId ? listUserClubSubscriptions(viewerUserId) : Promise.resolve([]),
      EventService.listPublicEvents({
        club: club.id,
        lifecycle: "upcoming",
        sort: "soonest",
        page: 1,
        limit: 48,
      }),
      EventService.listPublicEvents({
        club: club.id,
        lifecycle: "happening_now",
        sort: "soonest",
        page: 1,
        limit: 48,
      }),
      EventService.listPublicEvents({
        club: club.id,
        lifecycle: "archived",
        sort: "latest",
        page: 1,
        limit: 48,
      }),
    ]);

    const sub = userSubs.find((item) => item.clubId === club.id);
    const counts = eventCounts.get(club.id) ?? {
      upcoming: upcomingRes.meta.total,
      happeningNow: happeningNowRes.meta.total,
      past: pastRes.meta.total,
      total:
        upcomingRes.meta.total +
        happeningNowRes.meta.total +
        pastRes.meta.total,
    };

    const clubDto = toClubDirectoryItem(
      club,
      {
        subscriberCount: subscriberCounts.get(club.id) ?? 0,
        memberCount: memberCounts.get(club.id) ?? 0,
        events: counts,
      },
      sub ? { notifyEmail: sub.notifyEmail } : undefined,
    );

    return {
      club: {
        ...clubDto,
        happeningNowEventCount: counts.happeningNow,
        pastEventCount: counts.past,
      },
      upcomingEvents: upcomingRes.data,
      happeningNowEvents: happeningNowRes.data,
      pastEvents: pastRes.data,
    };
  } catch (err) {
    if (err instanceof DatabaseUnAccessibleError) throw err;
    throw new DatabaseUnAccessibleError(
      err instanceof Error ? err.message : "Database query failed",
    );
  }
}

export async function listTagDirectory(params: {
  search?: string;
  viewerUserId?: string;
} = {}): Promise<TagDirectoryItemDto[]> {
  try {
    const [tagsPage, userTagSubs] = await Promise.all([
      listTags({
        isActive: true,
        search: params.search?.trim() || undefined,
        limit: 100,
        sortBy: "name",
        sortOrder: "asc",
      }),
      params.viewerUserId
        ? listUserTagSubscriptions(params.viewerUserId)
        : Promise.resolve([]),
    ]);

    const tagIds = tagsPage.items.map((tag) => tag.id);
    const [eventCounts, followerCounts] = await Promise.all([
      countPublishedEventsByTagIds(tagIds),
      countFollowersByTagIds(tagIds),
    ]);

    const subMap = new Map(
      userTagSubs.map((sub) => [sub.tagId, { notifyEmail: sub.notifyEmail }]),
    );

    return tagsPage.items.map((tag) => {
      const sub = subMap.get(tag.id);
      return {
        id: tag.id,
        name: tag.name,
        slug: tag.slug,
        description: tag.description,
        color: tag.color,
        eventCount: eventCounts.get(tag.id) ?? 0,
        followerCount: followerCounts.get(tag.id) ?? 0,
        isFollowed: Boolean(sub),
        notifyEmail: sub?.notifyEmail ?? true,
      };
    });
  } catch (err) {
    throw new DatabaseUnAccessibleError(
      err instanceof Error ? err.message : "Database query failed",
    );
  }
}

export async function getUserSubscriptionSummary(userId: string): Promise<{
  clubCount: number;
  tagCount: number;
  state: SubscriptionStateDto;
}> {
  const [clubSubs, tagSubs] = await Promise.all([
    listUserClubSubscriptions(userId),
    listUserTagSubscriptions(userId),
  ]);

  return {
    clubCount: clubSubs.length,
    tagCount: tagSubs.length,
    state: {
      clubs: clubSubs.map((sub) => ({
        clubId: sub.clubId,
        notifyEmail: sub.notifyEmail,
        subscribedAt: sub.subscribedAt.toISOString(),
      })),
      tags: tagSubs.map((sub) => ({
        tagId: sub.tagId,
        notifyEmail: sub.notifyEmail,
        subscribedAt: sub.subscribedAt.toISOString(),
      })),
    },
  };
}
