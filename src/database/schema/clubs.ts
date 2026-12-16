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
import { citext } from "./columns";
import { clubStatusEnum } from "./enums";
import { users } from "./users";

export const clubs = pgTable(
  "clubs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    name: text("name").notNull(),
    slug: text("slug").notNull(),
    category: text("category"),
    description: text("description"),
    logoUrl: text("logo_url"),
    websiteUrl: text("website_url"),
    contactEmail: citext("contact_email"),
    feedSource: text("feed_source"),
    status: clubStatusEnum("status").notNull().default("pending"),
    verifiedBy: uuid("verified_by").references(() => users.id, {
      onDelete: "set null",
    }),
    verifiedAt: timestamp("verified_at", { withTimezone: true }),
    statusReason: text("status_reason"),
    suspendedBy: uuid("suspended_by").references(() => users.id, {
      onDelete: "set null",
    }),
    suspendedAt: timestamp("suspended_at", { withTimezone: true }),
    createdBy: uuid("created_by")
      .notNull()
      .references(() => users.id, { onDelete: "restrict" }),
    deletedAt: timestamp("deleted_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("clubs_slug_active_unique")
      .on(table.slug)
      .where(sql`${table.deletedAt} IS NULL`),
    index("clubs_created_by_idx").on(table.createdBy),
    index("clubs_verified_by_idx").on(table.verifiedBy),
    index("clubs_suspended_by_idx").on(table.suspendedBy),
    index("clubs_status_idx").on(table.status),
    index("clubs_category_idx").on(table.category),
    index("clubs_name_trgm_idx").using(
      "gin",
      sql`${table.name} gin_trgm_ops`,
    ),
    check("clubs_name_non_blank", sql`length(btrim(${table.name})) > 0`),
    check(
      "clubs_category_non_blank",
      sql`${table.category} IS NULL OR length(btrim(${table.category})) > 0`,
    ),
    check(
      "clubs_slug_format",
      sql`${table.slug} ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'`,
    ),
    check(
      "clubs_verified_requires_timestamp",
      sql`${table.status} <> 'verified' OR ${table.verifiedAt} IS NOT NULL`,
    ),
    check(
      "clubs_status_reason_length",
      sql`${table.statusReason} IS NULL OR (length(btrim(${table.statusReason})) > 0 AND length(${table.statusReason}) <= 500)`,
    ),
  ],
);

export type Club = typeof clubs.$inferSelect;
export type NewClub = typeof clubs.$inferInsert;
export type ClubUpdate = Partial<
  Omit<NewClub, "id" | "createdAt" | "updatedAt">
>;
