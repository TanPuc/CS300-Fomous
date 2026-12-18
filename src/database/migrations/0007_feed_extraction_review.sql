CREATE TYPE "public"."feed_post_status" AS ENUM('ok', 'not_post');--> statement-breakpoint
CREATE TYPE "public"."feed_review_status" AS ENUM('pending', 'approved', 'rejected');--> statement-breakpoint

CREATE TABLE "feed_posts" (
	"url" text PRIMARY KEY NOT NULL,
	"source_site" text NOT NULL,
	"status" "feed_post_status" NOT NULL,
	"title" text,
	"published_raw" text,
	"published_at" timestamp with time zone,
	"body_text" text,
	"body_html" text,
	"image_urls" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"outbound_links" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"source_note" text,
	"tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"sitemap_lastmod" text,
	"content_hash" text,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

CREATE INDEX "feed_posts_source_site_idx" ON "feed_posts" USING btree ("source_site");--> statement-breakpoint
CREATE INDEX "feed_posts_status_published_idx" ON "feed_posts" USING btree ("status","published_at");--> statement-breakpoint
CREATE TRIGGER "feed_posts_set_updated_at" BEFORE UPDATE ON "feed_posts" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint

CREATE TABLE "feed_extracted_events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"post_url" text NOT NULL,
	"content_hash" text NOT NULL,
	"prompt_version" text NOT NULL,
	"is_event" boolean NOT NULL,
	"llm_reason" text,
	"event_type" text,
	"title" text,
	"description" text,
	"banner_url" text,
	"start_at" timestamp with time zone,
	"end_at" timestamp with time zone,
	"registration_deadline" timestamp with time zone,
	"location_name" text,
	"location_address" text,
	"meeting_url" text,
	"registration_url" text,
	"extracted_tags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"club_id" uuid,
	"tag_ids" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"capacity" integer,
	"drl_points" integer,
	"drl_category" text,
	"review_status" "feed_review_status" DEFAULT 'pending' NOT NULL,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"review_note" text,
	"published_event_id" uuid,
	"edited_by" uuid,
	"edited_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "feed_extracted_events_capacity_positive" CHECK ("feed_extracted_events"."capacity" IS NULL OR "feed_extracted_events"."capacity" > 0),
	CONSTRAINT "feed_extracted_events_drl_points_range" CHECK ("feed_extracted_events"."drl_points" IS NULL OR ("feed_extracted_events"."drl_points" >= 1 AND "feed_extracted_events"."drl_points" <= 30)),
	CONSTRAINT "feed_extracted_events_drl_category_code" CHECK ("feed_extracted_events"."drl_category" IS NULL OR "feed_extracted_events"."drl_category" IN ('1.1','1.2','1.3','1.4','1.5','1.6','1.7','1.8','1.9','2.1','2.2','3.1','3.2','3.3','3.4','3.5','3.6','3.7','3.8','3.9','3.10','3.11','3.12','3.13','3.14','4.1','4.2','4.3','4.4','4.5','4.6','4.7','4.8','5.1','5.2','5.3','5.4','5.5','5.6','5.7','5.8','5.9','5.10','5.11')),
	CONSTRAINT "feed_extracted_events_review_note_length" CHECK ("feed_extracted_events"."review_note" IS NULL OR (length(btrim("feed_extracted_events"."review_note")) > 0 AND length("feed_extracted_events"."review_note") <= 500))
);--> statement-breakpoint

ALTER TABLE "feed_extracted_events" ADD CONSTRAINT "feed_extracted_events_post_url_feed_posts_url_fk" FOREIGN KEY ("post_url") REFERENCES "public"."feed_posts"("url") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_extracted_events" ADD CONSTRAINT "feed_extracted_events_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_extracted_events" ADD CONSTRAINT "feed_extracted_events_reviewed_by_users_id_fk" FOREIGN KEY ("reviewed_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_extracted_events" ADD CONSTRAINT "feed_extracted_events_published_event_id_events_id_fk" FOREIGN KEY ("published_event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_extracted_events" ADD CONSTRAINT "feed_extracted_events_edited_by_users_id_fk" FOREIGN KEY ("edited_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "feed_extracted_events_version_unique" ON "feed_extracted_events" USING btree ("post_url","content_hash","prompt_version");--> statement-breakpoint
CREATE INDEX "feed_extracted_events_post_url_idx" ON "feed_extracted_events" USING btree ("post_url");--> statement-breakpoint
CREATE INDEX "feed_extracted_events_review_queue_idx" ON "feed_extracted_events" USING btree ("review_status","is_event","created_at");--> statement-breakpoint
CREATE INDEX "feed_extracted_events_published_event_idx" ON "feed_extracted_events" USING btree ("published_event_id");--> statement-breakpoint
CREATE TRIGGER "feed_extracted_events_set_updated_at" BEFORE UPDATE ON "feed_extracted_events" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint

CREATE TABLE "feed_fetch_errors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid,
	"url" text NOT NULL,
	"source_site" text NOT NULL,
	"error" text NOT NULL,
	"attempted_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint

ALTER TABLE "feed_fetch_errors" ADD CONSTRAINT "feed_fetch_errors_run_id_feed_fetch_runs_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."feed_fetch_runs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_fetch_errors_site_attempted_idx" ON "feed_fetch_errors" USING btree ("source_site","attempted_at");--> statement-breakpoint
CREATE INDEX "feed_fetch_errors_run_id_idx" ON "feed_fetch_errors" USING btree ("run_id");--> statement-breakpoint

ALTER TABLE "feed_fetch_runs" ALTER COLUMN "club_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD COLUMN "source_site" text;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD COLUMN "run_type" text DEFAULT 'full' NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD COLUMN "triggered_by" uuid;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD COLUMN "events_extracted" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD COLUMN "summary" jsonb;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD CONSTRAINT "feed_fetch_runs_triggered_by_users_id_fk" FOREIGN KEY ("triggered_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "feed_fetch_runs_source_site_idx" ON "feed_fetch_runs" USING btree ("source_site");--> statement-breakpoint
CREATE INDEX "feed_fetch_runs_triggered_by_idx" ON "feed_fetch_runs" USING btree ("triggered_by");--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD CONSTRAINT "feed_fetch_runs_target_present" CHECK ("feed_fetch_runs"."club_id" IS NOT NULL OR "feed_fetch_runs"."source_site" IS NOT NULL);--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD CONSTRAINT "feed_fetch_runs_events_extracted_non_negative" CHECK ("feed_fetch_runs"."events_extracted" >= 0);--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD CONSTRAINT "feed_fetch_runs_run_type_valid" CHECK ("feed_fetch_runs"."run_type" IN ('retrieve', 'extract', 'full', 'sqlite_import'));
