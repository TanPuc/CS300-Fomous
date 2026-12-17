import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { feedReviewStatusEnum } from "./enums";
import { events } from "./events";
import { feedPosts } from "./feed-posts";
import { users } from "./users";

export const feedExtractedEvents = pgTable(
  "feed_extracted_events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    postUrl: text("post_url")
      .notNull()
      .references(() => feedPosts.url, { onDelete: "cascade" }),
    contentHash: text("content_hash").notNull(),
    promptVersion: text("prompt_version").notNull(),
    isEvent: boolean("is_event").notNull(),
    llmReason: text("llm_reason"),
    eventType: text("event_type"),
    title: text("title"),
    description: text("description"),
    bannerUrl: text("banner_url"),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    registrationDeadline: timestamp("registration_deadline", {
      withTimezone: true,
    }),
    locationName: text("location_name"),
    locationAddress: text("location_address"),
    meetingUrl: text("meeting_url"),
    registrationUrl: text("registration_url"),
    extractedTags: jsonb("extracted_tags")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    tagIds: jsonb("tag_ids")
      .$type<string[]>()
      .notNull()
      .default(sql`'[]'::jsonb`),
    capacity: integer("capacity"),
    drlPoints: integer("drl_points"),
    drlCategory: text("drl_category"),
    reviewStatus: feedReviewStatusEnum("review_status")
      .notNull()
      .default("pending"),
    reviewedBy: uuid("reviewed_by").references(() => users.id, {
      onDelete: "set null",
    }),
    reviewedAt: timestamp("reviewed_at", { withTimezone: true }),
    reviewNote: text("review_note"),
    publishedEventId: uuid("published_event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    editedBy: uuid("edited_by").references(() => users.id, {
      onDelete: "set null",
    }),
    editedAt: timestamp("edited_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("feed_extracted_events_version_unique").on(
      table.postUrl,
      table.contentHash,
      table.promptVersion,
    ),
    index("feed_extracted_events_post_url_idx").on(table.postUrl),
    index("feed_extracted_events_review_queue_idx").on(
      table.reviewStatus,
      table.isEvent,
      table.createdAt,
    ),
    index("feed_extracted_events_published_event_idx").on(
      table.publishedEventId,
    ),
    check(
      "feed_extracted_events_capacity_positive",
      sql`${table.capacity} IS NULL OR ${table.capacity} > 0`,
    ),
    check(
      "feed_extracted_events_drl_points_range",
      sql`${table.drlPoints} IS NULL OR (${table.drlPoints} >= 1 AND ${table.drlPoints} <= 30)`,
    ),
    check(
      "feed_extracted_events_drl_category_code",
      sql`${table.drlCategory} IS NULL OR ${table.drlCategory} IN ('1.1','1.2','1.3','1.4','1.5','1.6','1.7','1.8','1.9','2.1','2.2','3.1','3.2','3.3','3.4','3.5','3.6','3.7','3.8','3.9','3.10','3.11','3.12','3.13','3.14','4.1','4.2','4.3','4.4','4.5','4.6','4.7','4.8','5.1','5.2','5.3','5.4','5.5','5.6','5.7','5.8','5.9','5.10','5.11')`,
    ),
    check(
      "feed_extracted_events_review_note_length",
      sql`${table.reviewNote} IS NULL OR (length(btrim(${table.reviewNote})) > 0 AND length(${table.reviewNote}) <= 500)`,
    ),
  ],
);

export type FeedExtractedEvent = typeof feedExtractedEvents.$inferSelect;
export type NewFeedExtractedEvent = typeof feedExtractedEvents.$inferInsert;
export type FeedExtractedEventUpdate = Partial<
  Omit<NewFeedExtractedEvent, "id" | "createdAt" | "updatedAt">
>;
