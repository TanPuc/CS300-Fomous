-- The original scheduler migration may already have run on PR databases.
ALTER TABLE "feed_fetch_runs" ADD COLUMN IF NOT EXISTS "scheduled_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "feed_fetch_runs_site_schedule_unique" ON "feed_fetch_runs" USING btree ("source_site","scheduled_at");
