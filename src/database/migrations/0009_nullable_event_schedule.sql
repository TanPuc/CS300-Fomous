ALTER TABLE "events" DROP CONSTRAINT "events_end_after_start";--> statement-breakpoint
ALTER TABLE "events" DROP CONSTRAINT "events_registration_deadline_before_start";--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "start_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ALTER COLUMN "end_at" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_end_after_start" CHECK ("events"."start_at" IS NULL OR "events"."end_at" IS NULL OR "events"."end_at" > "events"."start_at");--> statement-breakpoint
ALTER TABLE "events" ADD CONSTRAINT "events_registration_deadline_before_start" CHECK ("events"."registration_deadline" IS NULL OR ("events"."start_at" IS NOT NULL AND "events"."registration_deadline" <= "events"."start_at"));--> statement-breakpoint
CREATE OR REPLACE FUNCTION "prevent_event_hard_delete"() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF OLD."publication_status" IN ('published', 'cancelled')
     OR (OLD."end_at" IS NOT NULL AND OLD."end_at" <= now())
     OR EXISTS (SELECT 1 FROM "event_resources" WHERE "event_id" = OLD."id") THEN
    RAISE EXCEPTION 'published, cancelled, past, or recap-bearing events must be soft-deleted'
      USING ERRCODE = '23514';
  END IF;
  RETURN OLD;
END;
$$;
