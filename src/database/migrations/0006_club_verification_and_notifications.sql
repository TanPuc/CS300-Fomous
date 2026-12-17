CREATE TYPE "public"."club_membership_role" AS ENUM('member', 'organizer');--> statement-breakpoint
CREATE TYPE "public"."club_audit_action" AS ENUM('created', 'proposed', 'updated', 'approved', 'rejected', 'suspended', 'reactivated', 'organizer_assigned', 'organizer_removed', 'member_added', 'member_removed', 'member_updated');--> statement-breakpoint
CREATE TYPE "public"."notification_type" AS ENUM('event_published', 'event_updated', 'event_cancelled', 'event_removed_by_admin', 'club_announcement', 'club_approved', 'club_rejected', 'club_suspended', 'club_reactivated', 'club_member_added');--> statement-breakpoint
CREATE TYPE "public"."email_delivery_status" AS ENUM('sent', 'logged', 'failed');--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "status_reason" text;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "suspended_by" uuid;--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "suspended_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_suspended_by_users_id_fk" FOREIGN KEY ("suspended_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "clubs_suspended_by_idx" ON "clubs" USING btree ("suspended_by");--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_status_reason_length" CHECK ("clubs"."status_reason" IS NULL OR (length(btrim("clubs"."status_reason")) > 0 AND length("clubs"."status_reason") <= 500));--> statement-breakpoint
ALTER TABLE "club_memberships" ADD COLUMN "club_role" "club_membership_role" DEFAULT 'organizer' NOT NULL;--> statement-breakpoint
ALTER TABLE "club_memberships" ADD COLUMN "member_title" text;--> statement-breakpoint
ALTER TABLE "club_memberships" ADD COLUMN "notes" text;--> statement-breakpoint
CREATE INDEX "club_memberships_club_role_idx" ON "club_memberships" USING btree ("club_id","club_role");--> statement-breakpoint
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_member_title_length" CHECK ("club_memberships"."member_title" IS NULL OR (length(btrim("club_memberships"."member_title")) > 0 AND length("club_memberships"."member_title") <= 100));--> statement-breakpoint
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_notes_length" CHECK ("club_memberships"."notes" IS NULL OR (length(btrim("club_memberships"."notes")) > 0 AND length("club_memberships"."notes") <= 300));--> statement-breakpoint
ALTER TABLE "media_assets" DROP CONSTRAINT IF EXISTS "media_assets_purpose_valid";--> statement-breakpoint
ALTER TABLE "media_assets" ADD CONSTRAINT "media_assets_purpose_valid" CHECK ("media_assets"."purpose" IN ('event_banner', 'event_photo', 'event_slide', 'event_document', 'club_logo'));--> statement-breakpoint
CREATE TABLE "club_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" uuid,
	"club_name_snapshot" text NOT NULL,
	"actor_id" uuid,
	"actor_role" "user_role" NOT NULL,
	"actor_name_snapshot" text NOT NULL,
	"actor_email_snapshot" "citext" NOT NULL,
	"target_user_id" uuid,
	"target_name_snapshot" text,
	"target_email_snapshot" "citext",
	"action" "club_audit_action" NOT NULL,
	"reason" text,
	"metadata" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_audit_logs_reason_length" CHECK ("club_audit_logs"."reason" IS NULL OR (length(btrim("club_audit_logs"."reason")) > 0 AND length("club_audit_logs"."reason") <= 500))
);--> statement-breakpoint
ALTER TABLE "club_audit_logs" ADD CONSTRAINT "club_audit_logs_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_audit_logs" ADD CONSTRAINT "club_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_audit_logs" ADD CONSTRAINT "club_audit_logs_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "club_audit_logs_club_created_idx" ON "club_audit_logs" USING btree ("club_id","created_at");--> statement-breakpoint
CREATE INDEX "club_audit_logs_created_at_idx" ON "club_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "club_audit_logs_action_idx" ON "club_audit_logs" USING btree ("action");--> statement-breakpoint
CREATE TABLE "notifications" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"type" "notification_type" NOT NULL,
	"title" text NOT NULL,
	"body" text NOT NULL,
	"href" text,
	"club_id" uuid,
	"event_id" uuid,
	"metadata" jsonb,
	"read_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "notifications_title_non_blank" CHECK (length(btrim("notifications"."title")) > 0),
	CONSTRAINT "notifications_body_non_blank" CHECK (length(btrim("notifications"."body")) > 0)
);--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "notifications_user_read_created_idx" ON "notifications" USING btree ("user_id","read_at","created_at");--> statement-breakpoint
CREATE INDEX "notifications_user_created_idx" ON "notifications" USING btree ("user_id","created_at");--> statement-breakpoint
CREATE TABLE "email_deliveries" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"recipient_user_id" uuid,
	"recipient_email" "citext" NOT NULL,
	"subject" text NOT NULL,
	"body_preview" text NOT NULL,
	"template_type" text NOT NULL,
	"club_id" uuid,
	"event_id" uuid,
	"status" "email_delivery_status" NOT NULL,
	"provider_message_id" text,
	"error_message" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "email_deliveries_subject_non_blank" CHECK (length(btrim("email_deliveries"."subject")) > 0)
);--> statement-breakpoint
ALTER TABLE "email_deliveries" ADD CONSTRAINT "email_deliveries_recipient_user_id_users_id_fk" FOREIGN KEY ("recipient_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_deliveries" ADD CONSTRAINT "email_deliveries_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "email_deliveries" ADD CONSTRAINT "email_deliveries_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "email_deliveries_event_created_idx" ON "email_deliveries" USING btree ("event_id","created_at");--> statement-breakpoint
CREATE INDEX "email_deliveries_club_created_idx" ON "email_deliveries" USING btree ("club_id","created_at");--> statement-breakpoint
CREATE INDEX "email_deliveries_created_at_idx" ON "email_deliveries" USING btree ("created_at");--> statement-breakpoint
CREATE TABLE "club_announcements" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" uuid NOT NULL,
	"event_id" uuid,
	"sender_id" uuid,
	"sender_name_snapshot" text NOT NULL,
	"subject" text NOT NULL,
	"message" text NOT NULL,
	"audience" jsonb NOT NULL,
	"recipient_count" integer DEFAULT 0 NOT NULL,
	"emails_sent" integer DEFAULT 0 NOT NULL,
	"emails_logged" integer DEFAULT 0 NOT NULL,
	"emails_failed" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "club_announcements_subject_non_blank" CHECK (length(btrim("club_announcements"."subject")) > 0 AND length("club_announcements"."subject") <= 160),
	CONSTRAINT "club_announcements_message_non_blank" CHECK (length(btrim("club_announcements"."message")) > 0 AND length("club_announcements"."message") <= 2000)
);--> statement-breakpoint
ALTER TABLE "club_announcements" ADD CONSTRAINT "club_announcements_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_announcements" ADD CONSTRAINT "club_announcements_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_announcements" ADD CONSTRAINT "club_announcements_sender_id_users_id_fk" FOREIGN KEY ("sender_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "club_announcements_club_created_idx" ON "club_announcements" USING btree ("club_id","created_at");--> statement-breakpoint
CREATE OR REPLACE FUNCTION "enforce_club_membership_role"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  acting_role "user_role";
BEGIN
  IF NEW."club_role" = 'member' THEN
    RETURN NEW;
  END IF;
  SELECT "role" INTO acting_role FROM "users" WHERE "id" = NEW."user_id";
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF acting_role NOT IN ('club_organizer', 'platform_admin') THEN
    RAISE EXCEPTION 'club organizer membership requires club_organizer or platform_admin role'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
DROP TRIGGER IF EXISTS "club_memberships_enforce_role" ON "club_memberships";--> statement-breakpoint
CREATE TRIGGER "club_memberships_enforce_role"
BEFORE INSERT OR UPDATE OF "user_id", "club_role" ON "club_memberships"
FOR EACH ROW EXECUTE FUNCTION "enforce_club_membership_role"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "enforce_event_creator"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  creator_role "user_role";
  host_status "club_status";
BEGIN
  SELECT "role" INTO creator_role FROM "users" WHERE "id" = NEW."created_by";
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF creator_role = 'platform_admin' THEN
    RETURN NEW;
  END IF;
  IF NEW."club_id" IS NULL OR creator_role <> 'club_organizer' OR NOT EXISTS (
    SELECT 1 FROM "club_memberships"
    WHERE "club_id" = NEW."club_id"
      AND "user_id" = NEW."created_by"
      AND "club_role" = 'organizer'
  ) THEN
    RAISE EXCEPTION 'event creator must be a platform admin or an organizer of the host club'
      USING ERRCODE = '23514';
  END IF;
  SELECT "status" INTO host_status FROM "clubs" WHERE "id" = NEW."club_id" AND "deleted_at" IS NULL;
  IF host_status = 'suspended' THEN
    RAISE EXCEPTION 'suspended clubs cannot create events'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;
