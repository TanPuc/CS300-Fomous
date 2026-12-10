import { sql } from "drizzle-orm";
import {
  boolean,
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { citext } from "./columns";
import { adminAuditActionEnum, userRoleEnum } from "./enums";
import { users } from "./users";

export const adminAuditLogs = pgTable(
  "admin_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    targetUserId: uuid("target_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    action: adminAuditActionEnum("action").notNull(),
    previousRole: userRoleEnum("previous_role").notNull(),
    newRole: userRoleEnum("new_role").notNull(),
    previousIsActive: boolean("previous_is_active").notNull(),
    newIsActive: boolean("new_is_active").notNull(),
    reason: text("reason"),
    actorNameSnapshot: text("actor_name_snapshot").notNull(),
    actorEmailSnapshot: citext("actor_email_snapshot").notNull(),
    targetNameSnapshot: text("target_name_snapshot").notNull(),
    targetEmailSnapshot: citext("target_email_snapshot").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("admin_audit_logs_created_at_idx").on(table.createdAt),
    index("admin_audit_logs_target_created_idx").on(
      table.targetUserId,
      table.createdAt,
      table.id,
    ),
    index("admin_audit_logs_actor_id_idx").on(table.actorId),
    index("admin_audit_logs_action_idx").on(table.action),
    check(
      "admin_audit_logs_reason_length",
      sql`${table.reason} is null or (length(btrim(${table.reason})) > 0 and length(${table.reason}) <= 500)`,
    ),
    check(
      "admin_audit_logs_has_change",
      sql`${table.previousRole} <> ${table.newRole} or ${table.previousIsActive} <> ${table.newIsActive}`,
    ),
  ],
);

export type AdminAuditLog = typeof adminAuditLogs.$inferSelect;
export type NewAdminAuditLog = typeof adminAuditLogs.$inferInsert;
