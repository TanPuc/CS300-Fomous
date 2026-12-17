import { sql } from "drizzle-orm";
import {
  check,
  index,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { citext } from "./columns";
import { clubAuditActionEnum, userRoleEnum } from "./enums";
import { users } from "./users";

export const clubAuditLogs = pgTable(
  "club_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    clubNameSnapshot: text("club_name_snapshot").notNull(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorRole: userRoleEnum("actor_role").notNull(),
    actorNameSnapshot: text("actor_name_snapshot").notNull(),
    actorEmailSnapshot: citext("actor_email_snapshot").notNull(),
    targetUserId: uuid("target_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    targetNameSnapshot: text("target_name_snapshot"),
    targetEmailSnapshot: citext("target_email_snapshot"),
    action: clubAuditActionEnum("action").notNull(),
    reason: text("reason"),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("club_audit_logs_club_created_idx").on(
      table.clubId,
      table.createdAt,
    ),
    index("club_audit_logs_created_at_idx").on(table.createdAt),
    index("club_audit_logs_action_idx").on(table.action),
    check(
      "club_audit_logs_reason_length",
      sql`${table.reason} IS NULL OR (length(btrim(${table.reason})) > 0 AND length(${table.reason}) <= 500)`,
    ),
  ],
);

export type ClubAuditLog = typeof clubAuditLogs.$inferSelect;
export type NewClubAuditLog = typeof clubAuditLogs.$inferInsert;
