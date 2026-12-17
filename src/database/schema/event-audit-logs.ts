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
import { eventAuditActionEnum, userRoleEnum } from "./enums";
import { events } from "./events";
import { users } from "./users";

export const eventAuditLogs = pgTable(
  "event_audit_logs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    actorId: uuid("actor_id").references(() => users.id, {
      onDelete: "set null",
    }),
    actorRole: userRoleEnum("actor_role").notNull(),
    actorNameSnapshot: text("actor_name_snapshot").notNull(),
    actorEmailSnapshot: citext("actor_email_snapshot").notNull(),
    eventTitleSnapshot: text("event_title_snapshot").notNull(),
    action: eventAuditActionEnum("action").notNull(),
    reason: text("reason"),
    metadata: jsonb("metadata").$type<Record<string, unknown> | null>(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("event_audit_logs_club_created_idx").on(
      table.clubId,
      table.createdAt,
    ),
    index("event_audit_logs_event_created_idx").on(
      table.eventId,
      table.createdAt,
    ),
    index("event_audit_logs_created_at_idx").on(table.createdAt),
    check(
      "event_audit_logs_reason_length",
      sql`${table.reason} is null or (length(btrim(${table.reason})) > 0 and length(${table.reason}) <= 500)`,
    ),
  ],
);

export type EventAuditLog = typeof eventAuditLogs.$inferSelect;
export type NewEventAuditLog = typeof eventAuditLogs.$inferInsert;
