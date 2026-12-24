import dotenv from "dotenv";
import { afterAll, beforeEach } from "vitest";
import { closeDb, getPool } from "../client";

dotenv.config({ path: ".env.local" });
dotenv.config();

const TABLES = [
  "admin_audit_logs",
  "club_announcements",
  "club_audit_logs",
  "email_deliveries",
  "event_audit_logs",
  "media_assets",
  "notifications",
  "calendar_event_links",
  "calendar_connections",
  "event_registrations",
  "event_resources",
  "event_tags",
  "events",
  "club_memberships",
  "user_club_subscriptions",
  "user_tag_subscriptions",
  "feed_fetch_errors",
  "feed_extracted_events",
  "feed_posts",
  "feed_fetch_runs",
  "feed_fetch_checkpoints",
  "tags",
  "clubs",
  "users",
];

beforeEach(async () => {
  // Constant table list, no user input. CASCADE covers any future join tables.
  await getPool().query(
    `TRUNCATE TABLE ${TABLES.join(", ")} RESTART IDENTITY CASCADE`,
  );
});

afterAll(async () => {
  await closeDb();
});
