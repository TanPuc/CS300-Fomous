import {
  index,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { calendarConnections } from "./calendar-connections";
import { calendarSyncStatusEnum } from "./enums";
import { events } from "./events";

export const calendarEventLinks = pgTable(
  "calendar_event_links",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    connectionId: uuid("connection_id")
      .notNull()
      .references(() => calendarConnections.id, { onDelete: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    providerCalendarId: text("provider_calendar_id")
      .notNull()
      .default("primary"),
    providerEventId: text("provider_event_id"),
    providerEtag: text("provider_etag"),
    syncStatus: calendarSyncStatusEnum("sync_status")
      .notNull()
      .default("pending"),
    lastSyncedAt: timestamp("last_synced_at", { withTimezone: true }),
    lastError: text("last_error"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("calendar_event_links_connection_event_unique").on(
      table.connectionId,
      table.eventId,
    ),
    uniqueIndex("calendar_event_links_remote_unique").on(
      table.connectionId,
      table.providerCalendarId,
      table.providerEventId,
    ),
    index("calendar_event_links_event_id_idx").on(table.eventId),
    index("calendar_event_links_sync_status_idx").on(table.syncStatus),
  ],
);

export type CalendarEventLink = typeof calendarEventLinks.$inferSelect;
export type NewCalendarEventLink = typeof calendarEventLinks.$inferInsert;
export type CalendarEventLinkUpdate = Partial<
  Omit<NewCalendarEventLink, "id" | "createdAt" | "updatedAt">
>;
