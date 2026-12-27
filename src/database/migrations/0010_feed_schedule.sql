ALTER TABLE "feed_fetch_runs" ADD COLUMN "scheduled_at" timestamp with time zone;--> statement-breakpoint
CREATE UNIQUE INDEX "feed_fetch_runs_site_schedule_unique" ON "feed_fetch_runs" ("source_site", "scheduled_at");
