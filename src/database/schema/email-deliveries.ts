import { sql } from "drizzle-orm";
import {
  check,
  index,
  pgTable,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";
import { clubs } from "./clubs";
import { citext } from "./columns";
import { emailDeliveryStatusEnum } from "./enums";
import { events } from "./events";
import { users } from "./users";

export const emailDeliveries = pgTable(
  "email_deliveries",
  {
    id: uuid("id").primaryKey().defaultRandom(),
    recipientUserId: uuid("recipient_user_id").references(() => users.id, {
      onDelete: "set null",
    }),
    recipientEmail: citext("recipient_email").notNull(),
    subject: text("subject").notNull(),
    bodyPreview: text("body_preview").notNull(),
    templateType: text("template_type").notNull(),
    clubId: uuid("club_id").references(() => clubs.id, {
      onDelete: "set null",
    }),
    eventId: uuid("event_id").references(() => events.id, {
      onDelete: "set null",
    }),
    status: emailDeliveryStatusEnum("status").notNull(),
    providerMessageId: text("provider_message_id"),
    errorMessage: text("error_message"),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    index("email_deliveries_event_created_idx").on(
      table.eventId,
      table.createdAt,
    ),
    index("email_deliveries_club_created_idx").on(
      table.clubId,
      table.createdAt,
    ),
    index("email_deliveries_created_at_idx").on(table.createdAt),
    check(
      "email_deliveries_subject_non_blank",
      sql`length(btrim(${table.subject})) > 0`,
    ),
  ],
);

export type EmailDelivery = typeof emailDeliveries.$inferSelect;
export type NewEmailDelivery = typeof emailDeliveries.$inferInsert;
