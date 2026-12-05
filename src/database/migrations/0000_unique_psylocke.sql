CREATE EXTENSION IF NOT EXISTS pgcrypto;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS citext;--> statement-breakpoint
CREATE EXTENSION IF NOT EXISTS pg_trgm;--> statement-breakpoint
CREATE TYPE "public"."calendar_provider" AS ENUM('google');--> statement-breakpoint
CREATE TYPE "public"."calendar_sync_status" AS ENUM('pending', 'synced', 'failed', 'removed');--> statement-breakpoint
CREATE TYPE "public"."club_status" AS ENUM('pending', 'verified', 'suspended');--> statement-breakpoint
CREATE TYPE "public"."event_lifecycle_status" AS ENUM('upcoming', 'happening_now', 'archived');--> statement-breakpoint
CREATE TYPE "public"."event_publication_status" AS ENUM('draft', 'published', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."event_resource_type" AS ENUM('recap', 'slides', 'photos', 'video', 'link', 'other');--> statement-breakpoint
CREATE TYPE "public"."feed_run_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."user_role" AS ENUM('student', 'club_organizer', 'platform_admin');--> statement-breakpoint
CREATE TABLE "calendar_connections" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"provider" "calendar_provider" DEFAULT 'google' NOT NULL,
	"provider_account_id" text NOT NULL,
	"account_email" "citext",
	"access_token" text NOT NULL,
	"refresh_token" text,
	"token_expires_at" timestamp with time zone NOT NULL,
	"scope" text,
	"sync_token" text,
	"connected_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_synced_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "calendar_event_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"connection_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"provider_calendar_id" text DEFAULT 'primary' NOT NULL,
	"provider_event_id" text,
	"provider_etag" text,
	"sync_status" "calendar_sync_status" DEFAULT 'pending' NOT NULL,
	"last_synced_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "club_memberships" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"granted_by" uuid,
	"granted_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "clubs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"logo_url" text,
	"website_url" text,
	"contact_email" "citext",
	"feed_source" text,
	"status" "club_status" DEFAULT 'pending' NOT NULL,
	"verified_by" uuid,
	"verified_at" timestamp with time zone,
	"created_by" uuid NOT NULL,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "clubs_name_non_blank" CHECK (length(btrim("clubs"."name")) > 0),
	CONSTRAINT "clubs_slug_format" CHECK ("clubs"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "clubs_verified_requires_timestamp" CHECK ("clubs"."status" <> 'verified' OR "clubs"."verified_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "event_resources" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"event_id" uuid NOT NULL,
	"resource_type" "event_resource_type" NOT NULL,
	"title" text NOT NULL,
	"url" text NOT NULL,
	"description" text,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"added_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_resources_title_non_blank" CHECK (length(btrim("event_resources"."title")) > 0)
);
--> statement-breakpoint
CREATE TABLE "event_tags" (
	"event_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"tagged_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "event_tags_pkey" PRIMARY KEY("event_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "events" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"description" text,
	"banner_url" text,
	"club_id" uuid,
	"created_by" uuid NOT NULL,
	"start_at" timestamp with time zone NOT NULL,
	"end_at" timestamp with time zone NOT NULL,
	"registration_deadline" timestamp with time zone,
	"location_name" text,
	"location_address" text,
	"meeting_url" text,
	"registration_url" text,
	"publication_status" "event_publication_status" DEFAULT 'draft' NOT NULL,
	"published_at" timestamp with time zone,
	"cancelled_at" timestamp with time zone,
	"deleted_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "events_title_non_blank" CHECK (length(btrim("events"."title")) > 0),
	CONSTRAINT "events_slug_format" CHECK ("events"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "events_end_after_start" CHECK ("events"."end_at" > "events"."start_at"),
	CONSTRAINT "events_registration_deadline_before_start" CHECK ("events"."registration_deadline" IS NULL OR "events"."registration_deadline" <= "events"."start_at"),
	CONSTRAINT "events_published_requires_timestamp" CHECK ("events"."publication_status" = 'draft' OR "events"."published_at" IS NOT NULL),
	CONSTRAINT "events_cancelled_requires_timestamp" CHECK ("events"."publication_status" <> 'cancelled' OR "events"."cancelled_at" IS NOT NULL)
);
--> statement-breakpoint
CREATE TABLE "feed_fetch_checkpoints" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"fetch_time" time NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "feed_fetch_runs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"club_id" uuid NOT NULL,
	"status" "feed_run_status" DEFAULT 'queued' NOT NULL,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"finished_at" timestamp with time zone,
	"items_fetched" integer DEFAULT 0 NOT NULL,
	"error_message" text,
	CONSTRAINT "feed_fetch_runs_items_fetched_non_negative" CHECK ("feed_fetch_runs"."items_fetched" >= 0),
	CONSTRAINT "feed_fetch_runs_finished_after_started" CHECK ("feed_fetch_runs"."finished_at" IS NULL OR "feed_fetch_runs"."finished_at" >= "feed_fetch_runs"."started_at")
);
--> statement-breakpoint
CREATE TABLE "tags" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"description" text,
	"color" text,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tags_name_non_blank" CHECK (length(btrim("tags"."name")) > 0),
	CONSTRAINT "tags_slug_format" CHECK ("tags"."slug" ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
	CONSTRAINT "tags_color_format" CHECK ("tags"."color" IS NULL OR "tags"."color" ~ '^#[0-9A-Fa-f]{6}$')
);
--> statement-breakpoint
CREATE TABLE "user_club_subscriptions" (
	"user_id" uuid NOT NULL,
	"club_id" uuid NOT NULL,
	"notify_email" boolean DEFAULT true NOT NULL,
	"subscribed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_club_subscriptions_pkey" PRIMARY KEY("user_id","club_id")
);
--> statement-breakpoint
CREATE TABLE "users" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" "citext" NOT NULL,
	"password_hash" text,
	"full_name" text NOT NULL,
	"avatar_url" text,
	"role" "user_role" DEFAULT 'student' NOT NULL,
	"email_verified_at" timestamp with time zone,
	"last_login_at" timestamp with time zone,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "users_full_name_non_blank" CHECK (length(btrim("users"."full_name")) > 0)
);
--> statement-breakpoint
ALTER TABLE "calendar_connections" ADD CONSTRAINT "calendar_connections_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event_links" ADD CONSTRAINT "calendar_event_links_connection_id_calendar_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."calendar_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "calendar_event_links" ADD CONSTRAINT "calendar_event_links_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "club_memberships" ADD CONSTRAINT "club_memberships_granted_by_users_id_fk" FOREIGN KEY ("granted_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_verified_by_users_id_fk" FOREIGN KEY ("verified_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_resources" ADD CONSTRAINT "event_resources_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_resources" ADD CONSTRAINT "event_resources_added_by_users_id_fk" FOREIGN KEY ("added_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_tags" ADD CONSTRAINT "event_tags_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_fetch_checkpoints" ADD CONSTRAINT "feed_fetch_checkpoints_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "feed_fetch_runs" ADD CONSTRAINT "feed_fetch_runs_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tags" ADD CONSTRAINT "tags_created_by_users_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_club_subscriptions" ADD CONSTRAINT "user_club_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_club_subscriptions" ADD CONSTRAINT "user_club_subscriptions_club_id_clubs_id_fk" FOREIGN KEY ("club_id") REFERENCES "public"."clubs"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_connections_user_provider_unique" ON "calendar_connections" USING btree ("user_id","provider");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_connections_provider_account_unique" ON "calendar_connections" USING btree ("provider","provider_account_id");--> statement-breakpoint
CREATE INDEX "calendar_connections_provider_idx" ON "calendar_connections" USING btree ("provider");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_links_connection_event_unique" ON "calendar_event_links" USING btree ("connection_id","event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "calendar_event_links_remote_unique" ON "calendar_event_links" USING btree ("connection_id","provider_calendar_id","provider_event_id");--> statement-breakpoint
CREATE INDEX "calendar_event_links_event_id_idx" ON "calendar_event_links" USING btree ("event_id");--> statement-breakpoint
CREATE INDEX "calendar_event_links_sync_status_idx" ON "calendar_event_links" USING btree ("sync_status");--> statement-breakpoint
CREATE UNIQUE INDEX "club_memberships_club_user_unique" ON "club_memberships" USING btree ("club_id","user_id");--> statement-breakpoint
CREATE INDEX "club_memberships_user_id_idx" ON "club_memberships" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "club_memberships_granted_by_idx" ON "club_memberships" USING btree ("granted_by");--> statement-breakpoint
CREATE UNIQUE INDEX "clubs_slug_active_unique" ON "clubs" USING btree ("slug") WHERE "clubs"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "clubs_created_by_idx" ON "clubs" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "clubs_verified_by_idx" ON "clubs" USING btree ("verified_by");--> statement-breakpoint
CREATE INDEX "clubs_status_idx" ON "clubs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "clubs_name_trgm_idx" ON "clubs" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "event_resources_event_type_url_unique" ON "event_resources" USING btree ("event_id","resource_type","url");--> statement-breakpoint
CREATE INDEX "event_resources_added_by_idx" ON "event_resources" USING btree ("added_by");--> statement-breakpoint
CREATE INDEX "event_tags_tag_id_idx" ON "event_tags" USING btree ("tag_id","event_id");--> statement-breakpoint
CREATE UNIQUE INDEX "events_slug_active_unique" ON "events" USING btree ("slug") WHERE "events"."deleted_at" IS NULL;--> statement-breakpoint
CREATE INDEX "events_club_id_idx" ON "events" USING btree ("club_id");--> statement-breakpoint
CREATE INDEX "events_created_by_idx" ON "events" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "events_start_at_idx" ON "events" USING btree ("start_at");--> statement-breakpoint
CREATE INDEX "events_end_at_idx" ON "events" USING btree ("end_at");--> statement-breakpoint
CREATE INDEX "events_publication_status_idx" ON "events" USING btree ("publication_status");--> statement-breakpoint
CREATE INDEX "events_public_feed_idx" ON "events" USING btree ("start_at","end_at") WHERE "events"."deleted_at" IS NULL AND "events"."publication_status" = 'published';--> statement-breakpoint
CREATE INDEX "events_title_trgm_idx" ON "events" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE UNIQUE INDEX "feed_fetch_checkpoints_fetch_time_unique" ON "feed_fetch_checkpoints" USING btree ("fetch_time");--> statement-breakpoint
CREATE INDEX "feed_fetch_checkpoints_created_by_idx" ON "feed_fetch_checkpoints" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "feed_fetch_checkpoints_is_active_idx" ON "feed_fetch_checkpoints" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "feed_fetch_runs_club_id_idx" ON "feed_fetch_runs" USING btree ("club_id");--> statement-breakpoint
CREATE INDEX "feed_fetch_runs_status_idx" ON "feed_fetch_runs" USING btree ("status");--> statement-breakpoint
CREATE INDEX "feed_fetch_runs_started_at_idx" ON "feed_fetch_runs" USING btree ("started_at");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_name_unique" ON "tags" USING btree ("name");--> statement-breakpoint
CREATE UNIQUE INDEX "tags_slug_unique" ON "tags" USING btree ("slug");--> statement-breakpoint
CREATE INDEX "tags_created_by_idx" ON "tags" USING btree ("created_by");--> statement-breakpoint
CREATE INDEX "tags_is_active_idx" ON "tags" USING btree ("is_active");--> statement-breakpoint
CREATE INDEX "tags_name_trgm_idx" ON "tags" USING gin ("name" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "user_club_subscriptions_club_id_idx" ON "user_club_subscriptions" USING btree ("club_id");--> statement-breakpoint
CREATE UNIQUE INDEX "users_email_unique" ON "users" USING btree ("email");--> statement-breakpoint
CREATE INDEX "users_role_idx" ON "users" USING btree ("role");--> statement-breakpoint
CREATE INDEX "users_is_active_idx" ON "users" USING btree ("is_active");CREATE OR REPLACE FUNCTION "set_updated_at"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  NEW."updated_at" = now();
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "users_set_updated_at" BEFORE UPDATE ON "users" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "clubs_set_updated_at" BEFORE UPDATE ON "clubs" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "club_memberships_set_updated_at" BEFORE UPDATE ON "club_memberships" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "tags_set_updated_at" BEFORE UPDATE ON "tags" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "events_set_updated_at" BEFORE UPDATE ON "events" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "event_resources_set_updated_at" BEFORE UPDATE ON "event_resources" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "calendar_connections_set_updated_at" BEFORE UPDATE ON "calendar_connections" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "calendar_event_links_set_updated_at" BEFORE UPDATE ON "calendar_event_links" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE TRIGGER "feed_fetch_checkpoints_set_updated_at" BEFORE UPDATE ON "feed_fetch_checkpoints" FOR EACH ROW EXECUTE FUNCTION "set_updated_at"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "enforce_club_membership_role"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  acting_role "user_role";
BEGIN
  SELECT "role" INTO acting_role FROM "users" WHERE "id" = NEW."user_id";
  IF NOT FOUND THEN
    RETURN NEW;
  END IF;
  IF acting_role NOT IN ('club_organizer', 'platform_admin') THEN
    RAISE EXCEPTION 'club membership requires club_organizer or platform_admin role'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "club_memberships_enforce_role"
BEFORE INSERT OR UPDATE OF "user_id" ON "club_memberships"
FOR EACH ROW EXECUTE FUNCTION "enforce_club_membership_role"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "enforce_event_creator"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  creator_role "user_role";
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
    WHERE "club_id" = NEW."club_id" AND "user_id" = NEW."created_by"
  ) THEN
    RAISE EXCEPTION 'event creator must be a platform admin or a member of the host club'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "events_enforce_creator"
BEFORE INSERT ON "events"
FOR EACH ROW EXECUTE FUNCTION "enforce_event_creator"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "enforce_event_publication"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  host_status "club_status";
  host_deleted_at timestamptz;
BEGIN
  IF TG_OP = 'UPDATE' THEN
    IF OLD."publication_status" IN ('published', 'cancelled')
       AND NEW."publication_status" = 'draft' THEN
      RAISE EXCEPTION 'published or cancelled events cannot return to draft'
        USING ERRCODE = '23514';
    END IF;
    IF OLD."publication_status" = 'cancelled'
       AND NEW."publication_status" = 'published' THEN
      RAISE EXCEPTION 'cancelled events cannot be published again'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW."publication_status" = 'published'
     AND (TG_OP = 'INSERT' OR OLD."publication_status" IS DISTINCT FROM 'published') THEN
    SELECT "status", "deleted_at" INTO host_status, host_deleted_at
    FROM "clubs" WHERE "id" = NEW."club_id";
    IF NOT FOUND OR host_deleted_at IS NOT NULL OR host_status <> 'verified' THEN
      RAISE EXCEPTION 'publishing requires an existing, non-deleted, verified host club'
        USING ERRCODE = '23514';
    END IF;
  END IF;

  IF NEW."publication_status" = 'cancelled'
     AND (TG_OP = 'INSERT' OR OLD."publication_status" NOT IN ('published', 'cancelled')) THEN
    RAISE EXCEPTION 'events can only be cancelled after publication'
      USING ERRCODE = '23514';
  END IF;

  IF NEW."publication_status" = 'published' THEN
    NEW."published_at" := COALESCE(NEW."published_at", now());
  ELSIF NEW."publication_status" = 'cancelled' THEN
    NEW."published_at" := COALESCE(NEW."published_at", now());
    NEW."cancelled_at" := COALESCE(NEW."cancelled_at", now());
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "events_enforce_publication"
BEFORE INSERT OR UPDATE ON "events"
FOR EACH ROW EXECUTE FUNCTION "enforce_event_publication"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "prevent_event_hard_delete"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."publication_status" IN ('published', 'cancelled')
     OR OLD."end_at" <= now()
     OR EXISTS (SELECT 1 FROM "event_resources" WHERE "event_id" = OLD."id") THEN
    RAISE EXCEPTION 'published, cancelled, past, or recap-bearing events must be soft-deleted'
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "events_prevent_hard_delete"
BEFORE DELETE ON "events"
FOR EACH ROW EXECUTE FUNCTION "prevent_event_hard_delete"();--> statement-breakpoint
CREATE OR REPLACE FUNCTION "enforce_tag_slug_immutable"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF NEW."slug" IS DISTINCT FROM OLD."slug"
     AND EXISTS (SELECT 1 FROM "event_tags" WHERE "tag_id" = OLD."id") THEN
    RAISE EXCEPTION 'tag slugs are immutable once applied to an event'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;--> statement-breakpoint
CREATE TRIGGER "tags_enforce_slug_immutable"
BEFORE UPDATE OF "slug" ON "tags"
FOR EACH ROW EXECUTE FUNCTION "enforce_tag_slug_immutable"();
