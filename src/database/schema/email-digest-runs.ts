import { sql } from "drizzle-orm";
import {
  check,
  date,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const emailDigestRuns = pgTable(
  "email_digest_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    digestDate: date("digest_date", { mode: "string" }).notNull(),
    status: text("status").notNull().default("running"),
    recipientCount: integer("recipient_count").notNull().default(0),
    sentCount: integer("sent_count").notNull().default(0),
    loggedCount: integer("logged_count").notNull().default(0),
    failedCount: integer("failed_count").notNull().default(0),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    errorMessage: text("error_message"),
  },
  (table) => [
    uniqueIndex("email_digest_runs_digest_date_unique").on(table.digestDate),
    check(
      "email_digest_runs_status_valid",
      sql`${table.status} IN ('running', 'succeeded', 'failed')`,
    ),
    check(
      "email_digest_runs_counts_non_negative",
      sql`${table.recipientCount} >= 0 AND ${table.sentCount} >= 0 AND ${table.loggedCount} >= 0 AND ${table.failedCount} >= 0`,
    ),
    check(
      "email_digest_runs_completed_after_started",
      sql`${table.completedAt} IS NULL OR ${table.completedAt} >= ${table.startedAt}`,
    ),
  ],
);

export type EmailDigestRun = typeof emailDigestRuns.$inferSelect;
export type NewEmailDigestRun = typeof emailDigestRuns.$inferInsert;
