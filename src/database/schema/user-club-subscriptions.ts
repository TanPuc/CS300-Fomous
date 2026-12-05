import {
  boolean,
  index,
  pgTable,
  primaryKey,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { users } from "./users";

export const userClubSubscriptions = pgTable(
  "user_club_subscriptions",
  {
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    notifyEmail: boolean("notify_email").notNull().default(true),
    subscribedAt: timestamp("subscribed_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "user_club_subscriptions_pkey",
      columns: [table.userId, table.clubId],
    }),
    index("user_club_subscriptions_club_id_idx").on(table.clubId),
  ],
);

export type UserClubSubscription = typeof userClubSubscriptions.$inferSelect;
export type NewUserClubSubscription =
  typeof userClubSubscriptions.$inferInsert;
export type UserClubSubscriptionUpdate = Partial<
  Pick<NewUserClubSubscription, "notifyEmail">
>;
