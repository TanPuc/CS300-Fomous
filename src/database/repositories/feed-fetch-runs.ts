import { and, asc, count, desc, eq, gte, inArray, lte, sql, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  feedFetchRuns,
  type FeedFetchRun,
  type FeedFetchRunUpdate,
  type FeedRunStatus,
  type NewFeedFetchRun,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateFeedFetchRunInput = NewFeedFetchRun;
export type UpdateFeedFetchRunInput = FeedFetchRunUpdate;

export interface FeedFetchRunListFilters {
  clubId?: string;
  sourceSite?: string;
  status?: FeedRunStatus;
  startedAfter?: Date;
  startedBefore?: Date;
}

export type FeedFetchRunSortKey = "startedAt" | "finishedAt";

export type FeedFetchRunListInput = PaginationInput &
  SortInput<FeedFetchRunSortKey> &
  FeedFetchRunListFilters;

const sortColumns = {
  startedAt: feedFetchRuns.startedAt,
  finishedAt: feedFetchRuns.finishedAt,
} as const;

export async function createFeedFetchRun(
  input: CreateFeedFetchRunInput,
): Promise<FeedFetchRun> {
  const [created] = await db.insert(feedFetchRuns).values(input).returning();
  return created;
}

export async function findFeedFetchRunById(
  id: string,
): Promise<FeedFetchRun | null> {
  const [run] = await db
    .select()
    .from(feedFetchRuns)
    .where(eq(feedFetchRuns.id, id))
    .limit(1);
  return run ?? null;
}

export async function listFeedFetchRuns(
  input: FeedFetchRunListInput = {},
): Promise<Paginated<FeedFetchRun>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.clubId) {
    conditions.push(eq(feedFetchRuns.clubId, input.clubId));
  }
  if (input.sourceSite) {
    conditions.push(eq(feedFetchRuns.sourceSite, input.sourceSite));
  }
  if (input.status) {
    conditions.push(eq(feedFetchRuns.status, input.status));
  }
  if (input.startedAfter) {
    conditions.push(gte(feedFetchRuns.startedAt, input.startedAfter));
  }
  if (input.startedBefore) {
    conditions.push(lte(feedFetchRuns.startedAt, input.startedBefore));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as FeedFetchRunSortKey] ?? sortColumns.startedAt;
  const order = input.sortOrder === "asc" ? asc(sortColumn) : desc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(feedFetchRuns)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(feedFetchRuns).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateFeedFetchRun(
  id: string,
  input: UpdateFeedFetchRunInput,
): Promise<FeedFetchRun | null> {
  if (Object.keys(input).length === 0) {
    return findFeedFetchRunById(id);
  }
  const [updated] = await db
    .update(feedFetchRuns)
    .set(input)
    .where(eq(feedFetchRuns.id, id))
    .returning();
  return updated ?? null;
}

export async function findActiveFeedFetchRunBySite(
  sourceSite: string,
): Promise<FeedFetchRun | null> {
  const [run] = await db
    .select()
    .from(feedFetchRuns)
    .where(
      and(
        eq(feedFetchRuns.sourceSite, sourceSite),
        inArray(feedFetchRuns.status, ["queued", "running"]),
      ),
    )
    .orderBy(desc(feedFetchRuns.startedAt))
    .limit(1);
  return run ?? null;
}

export async function completeFeedFetchRun(
  id: string,
  itemsFetched: number,
  extra: { eventsExtracted?: number; summary?: Record<string, unknown> } = {},
): Promise<FeedFetchRun | null> {
  // Use the database clock so finished_at can never precede started_at due to
  // client clock skew or millisecond truncation.
  const [updated] = await db
    .update(feedFetchRuns)
    .set({
      status: "succeeded",
      itemsFetched,
      ...(extra.eventsExtracted !== undefined
        ? { eventsExtracted: extra.eventsExtracted }
        : {}),
      ...(extra.summary !== undefined ? { summary: extra.summary } : {}),
      finishedAt: sql`now()`,
    })
    .where(eq(feedFetchRuns.id, id))
    .returning();
  return updated ?? null;
}

export async function failFeedFetchRun(
  id: string,
  errorMessage: string,
): Promise<FeedFetchRun | null> {
  const [updated] = await db
    .update(feedFetchRuns)
    .set({ status: "failed", errorMessage, finishedAt: sql`now()` })
    .where(eq(feedFetchRuns.id, id))
    .returning();
  return updated ?? null;
}

export async function hardDeleteFeedFetchRun(
  id: string,
): Promise<FeedFetchRun | null> {
  const [deleted] = await db
    .delete(feedFetchRuns)
    .where(eq(feedFetchRuns.id, id))
    .returning();
  return deleted ?? null;
}
