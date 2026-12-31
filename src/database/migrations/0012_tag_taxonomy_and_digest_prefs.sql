ALTER TABLE "tags" ADD COLUMN IF NOT EXISTS "is_system" boolean NOT NULL DEFAULT false;
UPDATE "tags" SET "is_system" = true, "color" = '#B45309' WHERE "slug" = 'drl';
--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "digest_frequency" text NOT NULL DEFAULT 'daily';
ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "digest_drl_only" boolean NOT NULL DEFAULT false;
--> statement-breakpoint
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'users_digest_frequency_valid'
  ) THEN
    ALTER TABLE "users"
      ADD CONSTRAINT "users_digest_frequency_valid"
      CHECK ("digest_frequency" IN ('daily', 'weekly', 'off'));
  END IF;
END $$;
