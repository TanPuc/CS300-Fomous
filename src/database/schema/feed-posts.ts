import { sql } from "drizzle-orm";
import { index, jsonb, pgTable, text, timestamp } from "drizzle-orm/pg-core";
import { feedPostStatusEnum } from "./enums";

export const feedPosts = pgTable(
  "feed_posts",
  {
    url: text("url").primaryKey(),
    sourceSite: text("source_site").notNull(),
    status: feedPostStatusEnum("status").notNull(),
    title: text("title"),
    publishedRaw: text("published_raw"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    bodyText: text("body_text"),
    bodyHtml: text("body_html"),
    imageUrls: jsonb("image_urls")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    outboundLinks: jsonb("outbound_links")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    sourceNote: text("source_note"),
    tags: jsonb("tags")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    sitemapLastmod: text("sitemap_lastmod"),
    contentHash: text("content_hash"),
    fetchedAt: timestamp("fetched_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("feed_posts_source_site_idx").on(table.sourceSite),
    index("feed_posts_status_published_idx").on(
      table.status,
      table.publishedAt,
    ),
  ],
);

export type FeedPost = typeof feedPosts.$inferSelect;
export type NewFeedPost = typeof feedPosts.$inferInsert;
export type FeedPostUpdate = Partial<Omit<NewFeedPost, "url" | "updatedAt">>;
