import { sql } from "drizzle-orm";
import {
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
import { feedRunStatusEnum } from "./enums";
import { users } from "./users";

export type FeedRunType = "retrieve" | "extract" | "full" | "sqlite_import";

export const feedFetchRuns = pgTable(
  "feed_fetch_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "restrict",
    }),
    sourceSite: text("source_site"),
    runType: text("run_type").$type<FeedRunType>().notNull().default("full"),
    triggeredBy: uuid("triggered_by").references(() => users.id, {
      onDelete: "set null",
    }),
    status: feedRunStatusEnum("status").notNull().default("queued"),
    scheduledAt: timestamp("scheduled_at", { withTimezone: true }),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    itemsFetched: integer("items_fetched").notNull().default(0),
    eventsExtracted: integer("events_extracted").notNull().default(0),
    errorMessage: text("error_message"),
    summary: jsonb("summary").$type<Record<string, unknown>>(),
  },
  (table) => [
    index("feed_fetch_runs_club_id_idx").on(table.clubId),
    index("feed_fetch_runs_source_site_idx").on(table.sourceSite),
    index("feed_fetch_runs_triggered_by_idx").on(table.triggeredBy),
    index("feed_fetch_runs_status_idx").on(table.status),
    index("feed_fetch_runs_started_at_idx").on(table.startedAt),
    uniqueIndex("feed_fetch_runs_site_schedule_unique").on(
      table.sourceSite,
      table.scheduledAt,
    ),
    check(
      "feed_fetch_runs_target_present",
      sql`${table.clubId} IS NOT NULL OR ${table.sourceSite} IS NOT NULL`,
    ),
    check(
      "feed_fetch_runs_items_fetched_non_negative",
      sql`${table.itemsFetched} >= 0`,
    ),
    check(
      "feed_fetch_runs_events_extracted_non_negative",
      sql`${table.eventsExtracted} >= 0`,
    ),
    check(
      "feed_fetch_runs_run_type_valid",
      sql`${table.runType} IN ('retrieve', 'extract', 'full', 'sqlite_import')`,
    ),
    check(
      "feed_fetch_runs_finished_after_started",
      sql`${table.finishedAt} IS NULL OR ${table.finishedAt} >= ${table.startedAt}`,
    ),
  ],
);

export type FeedFetchRun = typeof feedFetchRuns.$inferSelect;
export type NewFeedFetchRun = typeof feedFetchRuns.$inferInsert;
export type FeedFetchRunUpdate = Partial<
  Omit<NewFeedFetchRun, "id">
>;
