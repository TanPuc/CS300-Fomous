import { and, asc, count, desc, eq, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  feedFetchCheckpoints,
  type FeedFetchCheckpoint,
  type FeedFetchCheckpointUpdate,
  type NewFeedFetchCheckpoint,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateFeedFetchCheckpointInput = NewFeedFetchCheckpoint;
export type UpdateFeedFetchCheckpointInput = FeedFetchCheckpointUpdate;

export interface FeedFetchCheckpointListFilters {
  isActive?: boolean;
  createdBy?: string;
}

export type FeedFetchCheckpointSortKey = "fetchTime" | "createdAt" | "updatedAt";

export type FeedFetchCheckpointListInput = PaginationInput &
  SortInput<FeedFetchCheckpointSortKey> &
  FeedFetchCheckpointListFilters;

const sortColumns = {
  fetchTime: feedFetchCheckpoints.fetchTime,
  createdAt: feedFetchCheckpoints.createdAt,
  updatedAt: feedFetchCheckpoints.updatedAt,
} as const;

export async function createFeedFetchCheckpoint(
  input: CreateFeedFetchCheckpointInput,
): Promise<FeedFetchCheckpoint> {
  const [created] = await db
    .insert(feedFetchCheckpoints)
    .values(input)
    .returning();
  return created;
}

export async function findFeedFetchCheckpointById(
  id: string,
): Promise<FeedFetchCheckpoint | null> {
  const [checkpoint] = await db
    .select()
    .from(feedFetchCheckpoints)
    .where(eq(feedFetchCheckpoints.id, id))
    .limit(1);
  return checkpoint ?? null;
}

export async function findFeedFetchCheckpointByTime(
  fetchTime: string,
): Promise<FeedFetchCheckpoint | null> {
  const [checkpoint] = await db
    .select()
    .from(feedFetchCheckpoints)
    .where(eq(feedFetchCheckpoints.fetchTime, fetchTime))
    .limit(1);
  return checkpoint ?? null;
}

export async function listFeedFetchCheckpoints(
  input: FeedFetchCheckpointListInput = {},
): Promise<Paginated<FeedFetchCheckpoint>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.isActive !== undefined) {
    conditions.push(eq(feedFetchCheckpoints.isActive, input.isActive));
  }
  if (input.createdBy) {
    conditions.push(eq(feedFetchCheckpoints.createdBy, input.createdBy));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as FeedFetchCheckpointSortKey] ??
    sortColumns.fetchTime;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(feedFetchCheckpoints)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(feedFetchCheckpoints).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateFeedFetchCheckpoint(
  id: string,
  input: UpdateFeedFetchCheckpointInput,
): Promise<FeedFetchCheckpoint | null> {
  if (Object.keys(input).length === 0) {
    return findFeedFetchCheckpointById(id);
  }
  const [updated] = await db
    .update(feedFetchCheckpoints)
    .set(input)
    .where(eq(feedFetchCheckpoints.id, id))
    .returning();
  return updated ?? null;
}

export async function deactivateFeedFetchCheckpoint(
  id: string,
): Promise<FeedFetchCheckpoint | null> {
  return updateFeedFetchCheckpoint(id, { isActive: false });
}

export async function hardDeleteFeedFetchCheckpoint(
  id: string,
): Promise<FeedFetchCheckpoint | null> {
  const [deleted] = await db
    .delete(feedFetchCheckpoints)
    .where(eq(feedFetchCheckpoints.id, id))
    .returning();
  return deleted ?? null;
}
