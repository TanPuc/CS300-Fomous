import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  feedFetchErrors,
  type FeedFetchError,
  type NewFeedFetchError,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
} from "./types";

export interface FeedFetchErrorListFilters extends PaginationInput {
  sourceSite?: string;
  runId?: string;
}

export async function createFeedFetchError(
  input: NewFeedFetchError,
): Promise<FeedFetchError> {
  const [created] = await db
    .insert(feedFetchErrors)
    .values(input)
    .returning();
  return created;
}

export async function listFeedFetchErrors(
  input: FeedFetchErrorListFilters = {},
): Promise<Paginated<FeedFetchError>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.sourceSite && input.sourceSite !== "all") {
    conditions.push(eq(feedFetchErrors.sourceSite, input.sourceSite));
  }
  if (input.runId) {
    conditions.push(eq(feedFetchErrors.runId, input.runId));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(feedFetchErrors)
      .where(where)
      .orderBy(desc(feedFetchErrors.attemptedAt), desc(feedFetchErrors.id))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(feedFetchErrors).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}
