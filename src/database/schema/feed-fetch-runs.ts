import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { feedRunStatusEnum } from "./enums";

export const feedFetchRuns = pgTable(
  "feed_fetch_runs",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "restrict" }),
    status: feedRunStatusEnum("status").notNull().default("queued"),
    startedAt: timestamp("started_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    finishedAt: timestamp("finished_at", { withTimezone: true }),
    itemsFetched: integer("items_fetched").notNull().default(0),
    errorMessage: text("error_message"),
  },
  (table) => [
    index("feed_fetch_runs_club_id_idx").on(table.clubId),
    index("feed_fetch_runs_status_idx").on(table.status),
    index("feed_fetch_runs_started_at_idx").on(table.startedAt),
    check(
      "feed_fetch_runs_items_fetched_non_negative",
      sql`${table.itemsFetched} >= 0`,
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
