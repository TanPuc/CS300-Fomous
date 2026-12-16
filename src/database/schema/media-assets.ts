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
import { bytea } from "./columns";
import { events } from "./events";
import { users } from "./users";

export type MediaPurpose =
  | "event_banner"
  | "event_photo"
  | "event_slide"
  | "event_document"
  | "club_logo";

export const mediaAssets = pgTable(
  "media_assets",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    purpose: text("purpose").$type<MediaPurpose>().notNull(),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    uploadedBy: uuid("uploaded_by").references(() => users.id, {
      onDelete: "set null",
    }),
    originalFilename: text("original_filename").notNull(),
    mimeType: text("mime_type").notNull(),
    sizeBytes: integer("size_bytes").notNull(),
    width: integer("width"),
    height: integer("height"),
    data: bytea("data").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("media_assets_event_id_idx").on(table.eventId),
    index("media_assets_uploaded_by_idx").on(table.uploadedBy),
    check(
      "media_assets_purpose_valid",
      sql`${table.purpose} IN ('event_banner', 'event_photo', 'event_slide', 'event_document', 'club_logo')`,
    ),
    check("media_assets_size_positive", sql`${table.sizeBytes} > 0`),
  ],
);

export type MediaAsset = typeof mediaAssets.$inferSelect;
export type NewMediaAsset = typeof mediaAssets.$inferInsert;
