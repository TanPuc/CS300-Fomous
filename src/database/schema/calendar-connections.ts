import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { citext } from "./columns";
import { calendarProviderEnum } from "./enums";
import { users } from "./users";

export const calendarConnections = pgTable(
  "calendar_connections",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    provider: calendarProviderEnum("provider").notNull().default("google"),
    providerAccountId: text("provider_account_id").notNull(),
    accountEmail: citext("account_email"),
    accessToken: text("access_token").notNull(),
    refreshToken: text("refresh_token"),
    tokenExpiresAt: timestamp("token_expires_at", {
      withTimezone: true,
    }).notNull(),
    scope: text("scope"),
    syncToken: text("sync_token"),
    connectedAt: timestamp("connected_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    revokedAt: timestamp("revoked_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("calendar_connections_user_provider_unique").on(
      table.userId,
      table.provider,
    ),
    uniqueIndex("calendar_connections_provider_account_unique").on(
      table.provider,
      table.providerAccountId,
    ),
    index("calendar_connections_provider_idx").on(table.provider),
  ],
);

export type CalendarConnection = typeof calendarConnections.$inferSelect;
export type NewCalendarConnection = typeof calendarConnections.$inferInsert;
export type CalendarConnectionUpdate = Partial<
  Omit<NewCalendarConnection, "id" | "createdAt" | "updatedAt">
>;
/** Connection row that is safe to send to clients; secrets are omitted. */
export type PublicCalendarConnection = Omit<
  CalendarConnection,
  "accessToken" | "refreshToken" | "syncToken"
>;
export type CalendarConnectionCredentials = Pick<
  CalendarConnection,
  "id" | "userId" | "accessToken" | "refreshToken" | "syncToken" | "tokenExpiresAt"
>;
