import { and, asc, count, desc, eq, inArray, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  userClubSubscriptions,
  type NewUserClubSubscription,
  type UserClubSubscription,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
  type SortInput,
} from "./types";

export type CreateSubscriptionInput = NewUserClubSubscription;

export interface SubscriptionListFilters {
  userId?: string;
  clubId?: string;
  notifyEmail?: boolean;
}

export type SubscriptionSortKey = "subscribedAt";

export type SubscriptionListInput = PaginationInput &
  SortInput<SubscriptionSortKey> &
  SubscriptionListFilters;

const sortColumns = {
  subscribedAt: userClubSubscriptions.subscribedAt,
} as const;

export async function createSubscription(
  input: CreateSubscriptionInput,
): Promise<UserClubSubscription> {
  const [created] = await db
    .insert(userClubSubscriptions)
    .values(input)
    .returning();
  return created;
}

/** Re-subscribing is an upsert, per the schema rules. */
export async function upsertSubscription(
  input: CreateSubscriptionInput,
): Promise<UserClubSubscription> {
  const [subscription] = await db
    .insert(userClubSubscriptions)
    .values(input)
    .onConflictDoUpdate({
      target: [userClubSubscriptions.userId, userClubSubscriptions.clubId],
      set: { notifyEmail: input.notifyEmail ?? true },
    })
    .returning();
  return subscription;
}

export async function findSubscription(
  userId: string,
  clubId: string,
): Promise<UserClubSubscription | null> {
  const [subscription] = await db
    .select()
    .from(userClubSubscriptions)
    .where(
      and(
        eq(userClubSubscriptions.userId, userId),
        eq(userClubSubscriptions.clubId, clubId),
      ),
    )
    .limit(1);
  return subscription ?? null;
}

export async function listSubscriptions(
  input: SubscriptionListInput = {},
): Promise<Paginated<UserClubSubscription>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.userId) {
    conditions.push(eq(userClubSubscriptions.userId, input.userId));
  }
  if (input.clubId) {
    conditions.push(eq(userClubSubscriptions.clubId, input.clubId));
  }
  if (input.notifyEmail !== undefined) {
    conditions.push(eq(userClubSubscriptions.notifyEmail, input.notifyEmail));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;
  const sortColumn =
    sortColumns[input.sortBy as SubscriptionSortKey] ??
    sortColumns.subscribedAt;
  const order = input.sortOrder === "desc" ? desc(sortColumn) : asc(sortColumn);

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(userClubSubscriptions)
      .where(where)
      .orderBy(order)
      .limit(limit)
      .offset(offset),
    db
      .select({ value: count() })
      .from(userClubSubscriptions)
      .where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}

export async function updateSubscription(
  userId: string,
  clubId: string,
  input: Partial<Pick<CreateSubscriptionInput, "notifyEmail">>,
): Promise<UserClubSubscription | null> {
  if (Object.keys(input).length === 0) {
    return findSubscription(userId, clubId);
  }
  const [updated] = await db
    .update(userClubSubscriptions)
    .set(input)
    .where(
      and(
        eq(userClubSubscriptions.userId, userId),
        eq(userClubSubscriptions.clubId, clubId),
      ),
    )
    .returning();
  return updated ?? null;
}

export async function listUserClubSubscriptions(
  userId: string,
): Promise<UserClubSubscription[]> {
  return db
    .select()
    .from(userClubSubscriptions)
    .where(eq(userClubSubscriptions.userId, userId))
    .orderBy(desc(userClubSubscriptions.subscribedAt));
}

export async function listSubscribedClubIds(
  userId: string,
): Promise<string[]> {
  const rows = await db
    .select({ clubId: userClubSubscriptions.clubId })
    .from(userClubSubscriptions)
    .where(eq(userClubSubscriptions.userId, userId));
  return rows.map((row) => row.clubId);
}

export async function countSubscribersByClubIds(
  clubIds: string[],
): Promise<Map<string, number>> {
  const result = new Map<string, number>();
  if (clubIds.length === 0) {
    return result;
  }

  const rows = await db
    .select({
      clubId: userClubSubscriptions.clubId,
      value: count(),
    })
    .from(userClubSubscriptions)
    .where(inArray(userClubSubscriptions.clubId, clubIds))
    .groupBy(userClubSubscriptions.clubId);

  for (const row of rows) {
    result.set(row.clubId, Number(row.value));
  }
  return result;
}

export async function hardDeleteSubscription(
  userId: string,
  clubId: string,
): Promise<UserClubSubscription | null> {
  const [deleted] = await db
    .delete(userClubSubscriptions)
    .where(
      and(
        eq(userClubSubscriptions.userId, userId),
        eq(userClubSubscriptions.clubId, clubId),
      ),
    )
    .returning();
  return deleted ?? null;
}
