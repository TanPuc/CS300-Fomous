CREATE OR REPLACE FUNCTION "enforce_event_publication"() RETURNS trigger
LANGUAGE plpgsql AS $$
DECLARE
  host_status "club_status";
  host_deleted_at timestamptz;
  creator_role "user_role";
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
    IF NEW."club_id" IS NULL THEN
      SELECT "role" INTO creator_role FROM "users" WHERE "id" = NEW."created_by";
      IF NOT FOUND OR creator_role <> 'platform_admin' THEN
        RAISE EXCEPTION 'publishing without a host club requires a platform admin'
          USING ERRCODE = '23514';
      END IF;
    ELSE
      SELECT "status", "deleted_at" INTO host_status, host_deleted_at
      FROM "clubs" WHERE "id" = NEW."club_id";
      IF NOT FOUND OR host_deleted_at IS NOT NULL OR host_status <> 'verified' THEN
        RAISE EXCEPTION 'publishing requires an existing, non-deleted, verified host club'
          USING ERRCODE = '23514';
      END IF;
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
$$;
