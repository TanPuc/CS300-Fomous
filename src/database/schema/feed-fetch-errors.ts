import { index, pgTable, text, timestamp, uuid } from "drizzle-orm/pg-core";
import { feedFetchRuns } from "./feed-fetch-runs";

export const feedFetchErrors = pgTable(
  "feed_fetch_errors",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    runId: uuid("run_id").references(() => feedFetchRuns.id, {
      onDelete: "set null",
    }),
    url: text("url").notNull(),
    sourceSite: text("source_site").notNull(),
    error: text("error").notNull(),
    attemptedAt: timestamp("attempted_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("feed_fetch_errors_site_attempted_idx").on(
      table.sourceSite,
      table.attemptedAt,
    ),
    index("feed_fetch_errors_run_id_idx").on(table.runId),
  ],
);

export type FeedFetchError = typeof feedFetchErrors.$inferSelect;
export type NewFeedFetchError = typeof feedFetchErrors.$inferInsert;
