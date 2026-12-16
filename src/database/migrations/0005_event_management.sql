CREATE TYPE "public"."event_audit_action" AS ENUM('created', 'updated', 'published', 'cancelled', 'soft_deleted', 'hard_deleted', 'resources_updated');--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "capacity" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "drl_points" integer;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "drl_category" text;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "deleted_by" uuid;--> statement-breakpoint
ALTER TABLE "events" ADD COLUMN "deletion_reason" text;--> statement-breakpoint
CREATE TABLE "media_assets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"purpose" text NOT NULL,
	"event_id" uuid,
	"uploaded_by" uuid,
	"original_filename" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"width" integer,
	"height" integer,
	"data" "bytea" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "media_assets_purpose_valid" CHECK ("media_assets"."purpose" IN ('event_banner', 'event_photo', 'event_slide', 'event_document')),
	CONSTRAINT "media_assets_size_positive" CHECK ("media_assets"."size_bytes" > 0)
);
--> statement-breakpoint
CREATE TABLE "event_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid,
	"club_id" uuid,
	"actor_id" uuid,
	"actor_role" "user_role" NOT NULL,
	"actor_name_snapshot" text NOT NULL,
	"actor_email_snapshot" "citext" NOT NULL,
	"event_title_snapshot" text NOT NULL,
	"action" "event_audit_action" NOT NULL,
	"reason" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_audit_logs_reason_length" CHECK ("event_audit_logs"."reason" is null or (length(btrim("event_audit_logs"."reason")) > 0 and length("event_audit_logs"."reason") <= 500))
);
--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_updated_by_users_id_fk" FOREIGN KEY ("updated_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_deleted_by_users_id_fk" FOREIGN KEY ("deleted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_uploaded_by_users_id_fk" FOREIGN KEY ("uploaded_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_audit_logs" ADD CONSTRAINT "event_audit_logs_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_audit_logs" ADD CONSTRAINT "event_audit_logs_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_audit_logs" ADD CONSTRAINT "event_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "events_updated_by_idx" ON "events" USING btree ("updated_by");--> statement-breakpoint
CREATE INDEX "events_deleted_by_idx" ON "events" USING btree ("deleted_by");--> statement-breakpoint
CREATE INDEX "media_assets_event_id_idx" ON "media_assets" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "media_assets_uploaded_by_idx" ON "media_assets" USING btree ("uploaded_by");--> statement-breakpoint
CREATE INDEX "event_audit_logs_club_created_idx" ON "event_audit_logs" USING btree ("club_id","created_at");--> statement-breakpoint
CREATE INDEX "event_audit_logs_event_created_idx" ON "event_audit_logs" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "event_audit_logs_created_at_idx" ON "event_audit_logs" USING btree ("created_at");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_capacity_positive" CHECK ("events"."capacity" IS NULL OR "events"."capacity" > 0);--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_drl_points_range" CHECK ("events"."drl_points" IS NULL OR ("events"."drl_points" >= 1 AND "events"."drl_points" <= 30));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_drl_category_code" CHECK ("events"."drl_category" IS NULL OR "events"."drl_category" IN ('1.1','1.2','1.3','1.4','1.5','1.6','1.7','1.8','1.9','2.1','2.2','3.1','3.2','3.3','3.4','3.5','3.6','3.7','3.8','3.9','3.10','3.11','3.12','3.13','3.14','4.1','4.2','4.3','4.4','4.5','4.6','4.7','4.8','5.1','5.2','5.3','5.4','5.5','5.6','5.7','5.8','5.9','5.10','5.11'));--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_deletion_reason_length" CHECK ("events"."deletion_reason" IS NULL OR (length(btrim("events"."deletion_reason")) > 0 AND length("events"."deletion_reason") <= 500));
