import { and, asc, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  userTagSubscriptions,
  type NewUserTagSubscription,
  type UserTagSubscription,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateTagSubscriptionInput = NewUserTagSubscription;

export interface TagSubscriptionListFilters {
  userId?: string;
  tagId?: string;
  notifyEmail?: boolean;
}

export type TagSubscriptionSortKey = "subscribedAt";

export type TagSubscriptionListInput = PaginationInput &
  SortInput<TagSubscriptionSortKey> &
  TagSubscriptionListFilters;

const sortColumns = {
  subscribedAt: userTagSubscriptions.subscribedAt,
} as const;

export async function createTagSubscription(
  input: CreateTagSubscriptionInput,
): Promise<UserTagSubscription> {
  const [created] = await db
    .insert(userTagSubscriptions)
    .values(input)
    .returning();
  return created;
}

/** Re-following a tag is an upsert mirroring club subscriptions. */
export async function upsertTagSubscription(
  input: CreateTagSubscriptionInput,
): Promise<UserTagSubscription> {
  const [subscription] = await db
    .insert(userTagSubscriptions)
    .values(input)
    .onConflictDoUpdate({
      target: [userTagSubscriptions.userId, userTagSubscriptions.tagId],
      set: { notifyEmail: input.notifyEmail ?? true },
    })
    .returning();
  return subscription;
}

export async function findTagSubscription(
  userId: string,
  tagId: string,
): Promise<UserTagSubscription | null> {
  const [subscription] = await db
    .select()
    .from(userTagSubscriptions)
    .where(
      and(
        eq(userTagSubscriptions.userId, userId),
        eq(userTagSubscriptions.tagId, tagId),
      ),
    )
    .limit(1);
  return subscription ?? null;
}

export async function listTagSubscriptions(
  input: TagSubscriptionListInput = {},
): Promise<Paginated<UserTagSubscription>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.userId) {
    conditions.push(eq(userTagSubscriptions.userId, input.userId));
  }
  if (input.tagId) {
    conditions.push(eq(userTagSubscriptions.tagId, input.tagId));
  }
  if (input.notifyEmail !== undefined) {
    conditions.push(eq(userTagSubscriptions.notifyEmail, input.notifyEmail));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as TagSubscriptionSortKey] ??
    sortColumns.subscribedAt;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(userTagSubscriptions)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(userTagSubscriptions)
      .where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function listUserTagSubscriptions(
  userId: string,
): Promise<UserTagSubscription[]> {
  return db
    .select()
    .from(userTagSubscriptions)
    .where(eq(userTagSubscriptions.userId, userId))
    .orderBy(desc(userTagSubscriptions.subscribedAt));
}

export async function listFollowedTagIds(userId: string): Promise<string[]> {
  const rows = await db
    .select({ tagId: userTagSubscriptions.tagId })
    .from(userTagSubscriptions)
    .where(eq(userTagSubscriptions.userId, userId));
  return rows.map((row) => row.tagId);
}

export async function countFollowersByTagIds(
  tagIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (tagIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      tagId: userTagSubscriptions.tagId,
      value: count(),
    })
    .from(userTagSubscriptions)
    .where(inArray(userTagSubscriptions.tagId, tagIds))
    .groupBy(userTagSubscriptions.tagId);

  for (const row of rows) {
    result.set(row.tagId, Number(row.value));
  }
  return result;
}

export async function updateTagSubscription(
  userId: string,
  tagId: string,
  input: Partial<Pick<CreateTagSubscriptionInput, "notifyEmail">>,
): Promise<UserTagSubscription | null> {
  if (Object.keys(input).length === 0) {
    return findTagSubscription(userId, tagId);
  }
  const [updated] = await db
    .update(userTagSubscriptions)
    .set(input)
    .where(
      and(
        eq(userTagSubscriptions.userId, userId),
        eq(userTagSubscriptions.tagId, tagId),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function hardDeleteTagSubscription(
  userId: string,
  tagId: string,
): Promise<UserTagSubscription | null> {
  const [deleted] = await db
    .delete(userTagSubscriptions)
    .where(
      and(
        eq(userTagSubscriptions.userId, userId),
        eq(userTagSubscriptions.tagId, tagId),
      ),
    )
    .returning();
  return deleted ?? null;
}
