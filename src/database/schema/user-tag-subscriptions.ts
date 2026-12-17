import {
  boolean,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { tags } from "./tags";
import { users } from "./users";

export const userTagSubscriptions = pgTable(
  "user_tag_subscriptions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "cascade" }),
    notifyEmail: boolean("notify_email").notNull().default(true),
    subscribedAt: timestamp("subscribed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "user_tag_subscriptions_pkey",
      columns: [table.userId, table.tagId],
    }),
    index("user_tag_subscriptions_tag_id_idx").on(table.tagId),
  ],
);

export type UserTagSubscription = typeof userTagSubscriptions.$inferSelect;
export type NewUserTagSubscription = typeof userTagSubscriptions.$inferInsert;
export type UserTagSubscriptionUpdate = Partial<
  Pick<NewUserTagSubscription, "notifyEmail">
>;
