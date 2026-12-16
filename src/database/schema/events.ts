import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { eventPublicationStatusEnum } from "./enums";
import { users } from "./users";

export const events = pgTable(
  "events",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    slug: text("slug").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    bannerUrl: text("banner_url"),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "restrict",
    }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    startAt: timestamp("start_at", { withTimezone: true }),
    endAt: timestamp("end_at", { withTimezone: true }),
    registrationDeadline: timestamp("registration_deadline", {
      withTimezone: true,
    }),
    locationName: text("location_name"),
    locationAddress: text("location_address"),
    meetingUrl: text("meeting_url"),
    registrationUrl: text("registration_url"),
    publicationStatus: eventPublicationStatusEnum("publication_status")
      .notNull()
      .default("draft"),
    publishedAt: timestamp("published_at", { withTimezone: true }),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("events_slug_active_unique")
      .on(table.slug)
      .where(sql`${table.deletedAt} IS NULL`),
    index("events_club_id_idx").on(table.clubId),
    index("events_created_by_idx").on(table.createdBy),
    index("events_start_at_idx").on(table.startAt),
    index("events_end_at_idx").on(table.endAt),
    index("events_publication_status_idx").on(table.publicationStatus),
    index("events_public_feed_idx")
      .on(table.startAt, table.endAt)
      .where(
        sql`${table.deletedAt} IS NULL AND ${table.publicationStatus} = 'published'`,
      ),
    index("events_title_trgm_idx").using("gin", sql`${table.title} gin_trgm_ops`),
    check("events_title_non_blank", sql`length(btrim(${table.title})) > 0`),
    check(
      "events_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`,
    ),
    check(
      "events_end_after_start",
      sql`${table.startAt} IS NULL OR ${table.endAt} IS NULL OR ${table.endAt} > ${table.startAt}`,
    ),
    check(
      "events_registration_deadline_before_start",
      sql`${table.registrationDeadline} IS NULL OR (${table.startAt} IS NOT NULL AND ${table.registrationDeadline} <= ${table.startAt})`,
    ),
    check(
      "events_published_requires_timestamp",
      sql`${table.publicationStatus} = 'draft' OR ${table.publishedAt} IS NOT NULL`,
    ),
    check(
      "events_cancelled_requires_timestamp",
      sql`${table.publicationStatus} <> 'cancelled' OR ${table.cancelledAt} IS NOT NULL`,
    ),
  ],
);

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
export type EventUpdate = Partial<
  Omit<NewEvent, "id" | "createdAt" | "updatedAt">
>;
