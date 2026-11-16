import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";
import { eventResourceTypeEnum } from "./enums";
import { events } from "./events";
import { users } from "./users";

export const eventResources = pgTable(
  "event_resources",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    resourceType: eventResourceTypeEnum("resource_type").notNull(),
    title: text("title").notNull(),
    url: text("url").notNull(),
    description: text("description"),
    sortOrder: integer("sort_order").notNull().default(0),
    addedBy: uuid("added_by").references(() => users.id, {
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
    uniqueIndex("event_resources_event_type_url_unique").on(
      table.eventId,
      table.resourceType,
      table.url,
    ),
    index("event_resources_added_by_idx").on(table.addedBy),
    check(
      "event_resources_title_non_blank",
      sql`length(btrim(${table.title})) > 0`,
    ),
  ],
);

export type EventResource = typeof eventResources.$inferSelect;
export type NewEventResource = typeof eventResources.$inferInsert;
export type EventResourceUpdate = Partial<
  Omit<NewEventResource, "id" | "createdAt" | "updatedAt">
>;
