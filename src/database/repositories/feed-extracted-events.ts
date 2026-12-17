import {
  and,
  asc,
  count,
  desc,
  eq,
  ilike,
  isNotNull,
  isNull,
  or,
  sql,
  type SQL,
} from "drizzle-orm";
import { db } from "../client";
import {
  feedExtractedEvents,
  feedPosts,
  type FeedExtractedEvent,
  type FeedExtractedEventUpdate,
  type FeedPost,
  type FeedReviewStatus,
  type NewFeedExtractedEvent,
} from "../schema";
import {
  buildPaginated,
  escapeLike,
  normalizePagination,
  type Paginated,
  type PaginationInput,
} from "./types";

export type FeedQueueBucketFilter =
  | "pending"
  | "needs_attention"
  | "approved"
  | "rejected"
  | "non_events"
  | "all";

export type FeedQueueSortKey = "newest" | "oldest" | "start_soonest";

export interface FeedExtractedEventWithPost {
  extracted: FeedExtractedEvent;
  post: FeedPost;
}

export interface FeedExtractedListFilters extends PaginationInput {
  status?: FeedQueueBucketFilter;
  sourceSite?: string;
  search?: string;
  sort?: FeedQueueSortKey;
}

export interface FeedReviewBuckets {
  pending: number;
  needsAttention: number;
  approved: number;
  rejected: number;
  nonEvents: number;
}

function buildQueueConditions(
  filters: Omit<FeedExtractedListFilters, "page" | "limit" | "sort">,
): SQL | undefined {
  const conditions: SQL[] = [];

  if (filters.sourceSite && filters.sourceSite !== "all") {
    conditions.push(eq(feedPosts.sourceSite, filters.sourceSite));
  }

  if (filters.search?.trim()) {
    const pattern = `%${escapeLike(filters.search.trim())}%`;
    const searchCond = or(
      ilike(feedExtractedEvents.title, pattern),
      ilike(feedPosts.title, pattern),
      ilike(feedExtractedEvents.postUrl, pattern),
      ilike(feedPosts.sourceSite, pattern),
    );
    if (searchCond) {
      conditions.push(searchCond);
    }
  }

  switch (filters.status ?? "pending") {
    case "pending":
      conditions.push(
        eq(feedExtractedEvents.reviewStatus, "pending"),
        eq(feedExtractedEvents.isEvent, true),
      );
      break;
    case "needs_attention":
      conditions.push(
        eq(feedExtractedEvents.reviewStatus, "pending"),
        eq(feedExtractedEvents.isEvent, true),
        or(
          isNull(feedExtractedEvents.title),
          isNull(feedExtractedEvents.startAt),
          isNull(feedExtractedEvents.endAt),
          sql`btrim(coalesce(${feedExtractedEvents.title}, '')) = ''`,
          sql`${feedExtractedEvents.endAt} <= ${feedExtractedEvents.startAt}`,
          sql`(${feedExtractedEvents.registrationDeadline} IS NOT NULL AND ${feedExtractedEvents.registrationDeadline} > ${feedExtractedEvents.startAt})`,
        )!,
      );
      break;
    case "approved":
      conditions.push(eq(feedExtractedEvents.reviewStatus, "approved"));
      break;
    case "rejected":
      conditions.push(eq(feedExtractedEvents.reviewStatus, "rejected"));
      break;
    case "non_events":
      conditions.push(
        eq(feedExtractedEvents.isEvent, false),
        eq(feedExtractedEvents.reviewStatus, "pending"),
      );
      break;
    case "all":
      break;
  }

  return conditions.length > 0 ? and(...conditions) : undefined;
}

function buildQueueOrder(sort: FeedQueueSortKey = "newest") {
  if (sort === "oldest") {
    return [asc(feedExtractedEvents.createdAt), asc(feedExtractedEvents.id)];
  }
  if (sort === "start_soonest") {
    return [
      sql`(${feedExtractedEvents.startAt} IS NULL) ASC`,
      asc(feedExtractedEvents.startAt),
      desc(feedExtractedEvents.createdAt),
    ];
  }
  return [desc(feedExtractedEvents.createdAt), desc(feedExtractedEvents.id)];
}

export async function createFeedExtractedEvent(
  input: NewFeedExtractedEvent,
): Promise<FeedExtractedEvent> {
  const [created] = await db
    .insert(feedExtractedEvents)
    .values(input)
    .onConflictDoNothing({
      target: [
        feedExtractedEvents.postUrl,
        feedExtractedEvents.contentHash,
        feedExtractedEvents.promptVersion,
      ],
    })
    .returning();

  if (created) {
    return created;
  }

  const [existing] = await db
    .select()
    .from(feedExtractedEvents)
    .where(
      and(
        eq(feedExtractedEvents.postUrl, input.postUrl),
        eq(feedExtractedEvents.contentHash, input.contentHash),
        eq(feedExtractedEvents.promptVersion, input.promptVersion),
      ),
    )
    .limit(1);

  if (!existing) {
    throw new Error("Failed to insert or resolve extracted feed event.");
  }
  return existing;
}

export async function findFeedExtractedEventById(
  id: string,
): Promise<FeedExtractedEventWithPost | null> {
  const [row] = await db
    .select({
      extracted: feedExtractedEvents,
      post: feedPosts,
    })
    .from(feedExtractedEvents)
    .innerJoin(feedPosts, eq(feedExtractedEvents.postUrl, feedPosts.url))
    .where(eq(feedExtractedEvents.id, id))
    .limit(1);

  return row ?? null;
}

export async function updateFeedExtractedEvent(
  id: string,
  input: FeedExtractedEventUpdate,
): Promise<FeedExtractedEvent | null> {
  if (Object.keys(input).length === 0) {
    const existing = await findFeedExtractedEventById(id);
    return existing?.extracted ?? null;
  }

  const [updated] = await db
    .update(feedExtractedEvents)
    .set(input)
    .where(eq(feedExtractedEvents.id, id))
    .returning();
  return updated ?? null;
}

export async function listFeedExtractedEventsWithPosts(
  input: FeedExtractedListFilters = {},
): Promise<Paginated<FeedExtractedEventWithPost>> {
  const { page, limit, offset } = normalizePagination(input);
  const where = buildQueueConditions(input);
  const orderBy = buildQueueOrder(input.sort);

  const [items, [totalRow]] = await Promise.all([
    db
      .select({
        extracted: feedExtractedEvents,
        post: feedPosts,
      })
      .from(feedExtractedEvents)
      .innerJoin(feedPosts, eq(feedExtractedEvents.postUrl, feedPosts.url))
      .where(where)
      .orderBy(...orderBy)
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(feedExtractedEvents)
      .innerJoin(feedPosts, eq(feedExtractedEvents.postUrl, feedPosts.url))
      .where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function countFeedReviewBuckets(
  sourceSite?: string,
): Promise<FeedReviewBuckets> {
  const siteCondition =
    sourceSite && sourceSite !== "all"
      ? eq(feedPosts.sourceSite, sourceSite)
      : undefined;

  const countWith = async (extra: SQL) => {
    const where = siteCondition ? and(siteCondition, extra) : extra;
    const [row] = await db
      .select({ value: count() })
      .from(feedExtractedEvents)
      .innerJoin(feedPosts, eq(feedExtractedEvents.postUrl, feedPosts.url))
      .where(where);
    return row?.value ?? 0;
  };

  const [pending, needsAttention, approved, rejected, nonEvents] =
    await Promise.all([
      countWith(
        and(
          eq(feedExtractedEvents.reviewStatus, "pending"),
          eq(feedExtractedEvents.isEvent, true),
        )!,
      ),
      countWith(
        and(
          eq(feedExtractedEvents.reviewStatus, "pending"),
          eq(feedExtractedEvents.isEvent, true),
          or(
            isNull(feedExtractedEvents.title),
            isNull(feedExtractedEvents.startAt),
            isNull(feedExtractedEvents.endAt),
            sql`btrim(coalesce(${feedExtractedEvents.title}, '')) = ''`,
            sql`${feedExtractedEvents.endAt} <= ${feedExtractedEvents.startAt}`,
            sql`(${feedExtractedEvents.registrationDeadline} IS NOT NULL AND ${feedExtractedEvents.registrationDeadline} > ${feedExtractedEvents.startAt})`,
          )!,
        )!,
      ),
      countWith(eq(feedExtractedEvents.reviewStatus, "approved")),
      countWith(eq(feedExtractedEvents.reviewStatus, "rejected")),
      countWith(
        and(
          eq(feedExtractedEvents.isEvent, false),
          eq(feedExtractedEvents.reviewStatus, "pending"),
        )!,
      ),
    ]);

  return { pending, needsAttention, approved, rejected, nonEvents };
}

export async function findQueueNeighbors(
  id: string,
  input: Omit<FeedExtractedListFilters, "page" | "limit"> = {},
): Promise<{
  prevId: string | null;
  nextId: string | null;
  index: number;
  total: number;
}> {
  const where = buildQueueConditions(input);
  const orderBy = buildQueueOrder(input.sort);

  const rows = await db
    .select({ id: feedExtractedEvents.id })
    .from(feedExtractedEvents)
    .innerJoin(feedPosts, eq(feedExtractedEvents.postUrl, feedPosts.url))
    .where(where)
    .orderBy(...orderBy);

  const idx = rows.findIndex((row) => row.id === id);
  if (idx === -1) {
    return {
      prevId: null,
      nextId: rows[0]?.id ?? null,
      index: 0,
      total: rows.length,
    };
  }

  return {
    prevId: idx > 0 ? rows[idx - 1].id : null,
    nextId: idx + 1 < rows.length ? rows[idx + 1].id : null,
    index: idx + 1,
    total: rows.length,
  };
}

export async function countPendingFeedEvents(): Promise<number> {
  const [row] = await db
    .select({ value: count() })
    .from(feedExtractedEvents)
    .where(
      and(
        eq(feedExtractedEvents.reviewStatus, "pending"),
        eq(feedExtractedEvents.isEvent, true),
      ),
    );
  return row?.value ?? 0;
}

export function isTerminalReviewStatus(status: FeedReviewStatus): boolean {
  return status === "approved" || status === "rejected";
}

export { isNotNull };
