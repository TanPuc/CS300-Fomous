import { and, count, desc, eq, type SQL } from "drizzle-orm";
import { db } from "../client";
import {
  feedPosts,
  type FeedPost,
  type FeedPostStatus,
  type NewFeedPost,
} from "../schema";
import {
  buildPaginated,
  normalizePagination,
  type Paginated,
  type PaginationInput,
} from "./types";

export interface FeedPostListFilters extends PaginationInput {
  sourceSite?: string;
  status?: FeedPostStatus;
}

export async function upsertFeedPost(input: NewFeedPost): Promise<FeedPost> {
  const [saved] = await db
    .insert(feedPosts)
    .values(input)
    .onConflictDoUpdate({
      target: feedPosts.url,
      set: {
        sourceSite: input.sourceSite,
        status: input.status,
        title: input.title ?? null,
        publishedRaw: input.publishedRaw ?? null,
        publishedAt: input.publishedAt ?? null,
        bodyText: input.bodyText ?? null,
        bodyHtml: input.bodyHtml ?? null,
        imageUrls: input.imageUrls ?? [],
        outboundLinks: input.outboundLinks ?? [],
        sourceNote: input.sourceNote ?? null,
        tags: input.tags ?? [],
        sitemapLastmod: input.sitemapLastmod ?? null,
        contentHash: input.contentHash ?? null,
        fetchedAt: input.fetchedAt ?? new Date(),
      },
    })
    .returning();
  return saved;
}

export async function findFeedPostByUrl(url: string): Promise<FeedPost | null> {
  const [row] = await db
    .select()
    .from(feedPosts)
    .where(eq(feedPosts.url, url))
    .limit(1);
  return row ?? null;
}

export async function listFeedPosts(
  input: FeedPostListFilters = {},
): Promise<Paginated<FeedPost>> {
  const { page, limit, offset } = normalizePagination(input);
  const conditions: SQL[] = [];

  if (input.sourceSite) {
    conditions.push(eq(feedPosts.sourceSite, input.sourceSite));
  }
  if (input.status) {
    conditions.push(eq(feedPosts.status, input.status));
  }

  const where = conditions.length > 0 ? and(...conditions) : undefined;

  const [items, [totalRow]] = await Promise.all([
    db
      .select()
      .from(feedPosts)
      .where(where)
      .orderBy(desc(feedPosts.publishedAt), desc(feedPosts.fetchedAt))
      .limit(limit)
      .offset(offset),
    db.select({ value: count() }).from(feedPosts).where(where),
  ]);

  return buildPaginated(items, totalRow?.value ?? 0, page, limit);
}
