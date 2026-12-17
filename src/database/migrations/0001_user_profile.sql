ALTER TABLE "users" ADD COLUMN "auth0_subject" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "student_id" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "faculty" text;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "profile_avatar" "bytea";--> statement-breakpoint
CREATE UNIQUE INDEX "users_auth0_subject_unique" ON "users" USING btree ("auth0_subject");