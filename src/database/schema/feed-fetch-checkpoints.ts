import { boolean, index, pgTable, time, timestamp, uniqueIndex, uuid } from "drizzle-orm/pg-core";
import { users } from "./users";

export const feedFetchCheckpoints = pgTable(
  "feed_fetch_checkpoints",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    fetchTime: time("fetch_time").notNull(),
    isActive: boolean("is_active").notNull().default(true),
    createdBy: uuid("created_by").references(() => users.id, {
      onDelete: "set null",
    }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("feed_fetch_checkpoints_fetch_time_unique").on(table.fetchTime),
    index("feed_fetch_checkpoints_created_by_idx").on(table.createdBy),
    index("feed_fetch_checkpoints_is_active_idx").on(table.isActive),
  ],
);

export type FeedFetchCheckpoint = typeof feedFetchCheckpoints.$inferSelect;
export type NewFeedFetchCheckpoint = typeof feedFetchCheckpoints.$inferInsert;
export type FeedFetchCheckpointUpdate = Partial<
  Omit<NewFeedFetchCheckpoint, "id" | "createdAt" | "updatedAt">
>;
