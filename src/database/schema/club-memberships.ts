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
import { clubMembershipRoleEnum } from "./enums";
import { users } from "./users";

export const clubMemberships = pgTable(
  "club_memberships",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clubRole: clubMembershipRoleEnum("club_role")
      .notNull()
      .default("organizer"),
    memberTitle: text("member_title"),
    notes: text("notes"),
    grantedBy: uuid("granted_by").references(() => users.id, {
      onDelete: "set null",
    }),
    grantedAt: timestamp("granted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("club_memberships_club_user_unique").on(
      table.clubId,
      table.userId,
    ),
    index("club_memberships_user_id_idx").on(table.userId),
    index("club_memberships_granted_by_idx").on(table.grantedBy),
    index("club_memberships_club_role_idx").on(table.clubId, table.clubRole),
    check(
      "club_memberships_member_title_length",
      sql`${table.memberTitle} IS NULL OR (length(btrim(${table.memberTitle})) > 0 AND length(${table.memberTitle}) <= 100)`,
    ),
    check(
      "club_memberships_notes_length",
      sql`${table.notes} IS NULL OR (length(btrim(${table.notes})) > 0 AND length(${table.notes}) <= 300)`,
    ),
  ],
);

export type ClubMembership = typeof clubMemberships.$inferSelect;
export type NewClubMembership = typeof clubMemberships.$inferInsert;
export type ClubMembershipUpdate = Partial<
  Omit<NewClubMembership, "id" | "createdAt" | "updatedAt">
>;
