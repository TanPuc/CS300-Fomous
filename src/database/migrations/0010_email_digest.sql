CREATE TABLE "email_digest_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"digest_date" date NOT NULL,
	"status" text DEFAULT 'running' NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"sent_count" integer DEFAULT 0 NOT NULL,
	"logged_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"error_message" text,
	CONSTRAINT "email_digest_runs_status_valid" CHECK ("email_digest_runs"."status" IN ('running', 'succeeded', 'failed')),
	CONSTRAINT "email_digest_runs_counts_non_negative" CHECK ("email_digest_runs"."recipient_count" >= 0 AND "email_digest_runs"."sent_count" >= 0 AND "email_digest_runs"."logged_count" >= 0 AND "email_digest_runs"."failed_count" >= 0),
	CONSTRAINT "email_digest_runs_completed_after_started" CHECK ("email_digest_runs"."completed_at" IS NULL OR "email_digest_runs"."completed_at" >= "email_digest_runs"."started_at")
);
--> statement-breakpoint
CREATE UNIQUE INDEX "email_digest_runs_digest_date_unique" ON "email_digest_runs" USING btree ("digest_date");
