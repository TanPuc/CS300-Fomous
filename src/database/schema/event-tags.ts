import { index, pgTable, primaryKey, timestamp, uuid } from "drizzle-orm/pg-core";
import { events } from "./events";
import { tags } from "./tags";

export const eventTags = pgTable(
  "event_tags",
  {
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    tagId: uuid("tag_id")
      .notNull()
      .references(() => tags.id, { onDelete: "restrict" }),
    taggedAt: timestamp("tagged_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    primaryKey({
      name: "event_tags_pkey",
      columns: [table.eventId, table.tagId],
    }),
    index("event_tags_tag_id_idx").on(table.tagId, table.eventId),
  ],
);

export type EventTag = typeof eventTags.$inferSelect;
export type NewEventTag = typeof eventTags.$inferInsert;
export type EventTagUpdate = Partial<Pick<NewEventTag, "taggedAt">>;
