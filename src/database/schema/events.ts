import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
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
    updatedBy: uuid("updated_by").references(() => users.id, {
      onDelete: "set null",
    }),
    deletedBy: uuid("deleted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    deletionReason: text("deletion_reason"),
    capacity: integer("capacity"),
    drlPoints: integer("drl_points"),
    drlCategory: text("drl_category"),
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
    index("events_updated_by_idx").on(table.updatedBy),
    index("events_deleted_by_idx").on(table.deletedBy),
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
    check(
      "events_capacity_positive",
      sql`${table.capacity} IS NULL OR ${table.capacity} > 0`,
    ),
    check(
      "events_drl_points_range",
      sql`${table.drlPoints} IS NULL OR (${table.drlPoints} >= 1 AND ${table.drlPoints} <= 30)`,
    ),
    check(
      "events_drl_category_code",
      sql`${table.drlCategory} IS NULL OR ${table.drlCategory} IN ('1.1','1.2','1.3','1.4','1.5','1.6','1.7','1.8','1.9','2.1','2.2','3.1','3.2','3.3','3.4','3.5','3.6','3.7','3.8','3.9','3.10','3.11','3.12','3.13','3.14','4.1','4.2','4.3','4.4','4.5','4.6','4.7','4.8','5.1','5.2','5.3','5.4','5.5','5.6','5.7','5.8','5.9','5.10','5.11')`,
    ),
    check(
      "events_deletion_reason_length",
      sql`${table.deletionReason} IS NULL OR (length(btrim(${table.deletionReason})) > 0 AND length(${table.deletionReason}) <= 500)`,
    ),
  ],
);

export type Event = typeof events.$inferSelect;
export type NewEvent = typeof events.$inferInsert;
export type EventUpdate = Partial<
  Omit<NewEvent, "id" | "createdAt" | "updatedAt">
>;
