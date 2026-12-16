import { sql } from "drizzle-orm";
import {
  check,
  index,
  integer,
  jsonb,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { events } from "./events";
import { users } from "./users";

export type ClubAnnouncementAudience =
  | "members"
  | "subscribers"
  | "registrants";

export const clubAnnouncements = pgTable(
  "club_announcements",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    clubId: uuid("club_id")
      .notNull()
      .references(() => clubs.id, { onDelete: "cascade" }),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    senderId: uuid("sender_id").references(() => users.id, {
      onDelete: "set null",
    }),
    senderNameSnapshot: text("sender_name_snapshot").notNull(),
    subject: text("subject").notNull(),
    message: text("message").notNull(),
    audience: jsonb("audience")
      .$type<ClubAnnouncementAudience[]>()
      .notNull(),
    recipientCount: integer("recipient_count").notNull().default(0),
    emailsSent: integer("emails_sent").notNull().default(0),
    emailsLogged: integer("emails_logged").notNull().default(0),
    emailsFailed: integer("emails_failed").notNull().default(0),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("club_announcements_club_created_idx").on(
      table.clubId,
      table.createdAt,
    ),
    check(
      "club_announcements_subject_non_blank",
      sql`length(btrim(${table.subject})) > 0 AND length(${table.subject}) <= 160`,
    ),
    check(
      "club_announcements_message_non_blank",
      sql`length(btrim(${table.message})) > 0 AND length(${table.message}) <= 2000`,
    ),
  ],
);

export type ClubAnnouncement = typeof clubAnnouncements.$inferSelect;
export type NewClubAnnouncement = typeof clubAnnouncements.$inferInsert;
