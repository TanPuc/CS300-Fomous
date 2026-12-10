CREATE TYPE "public"."admin_audit_action" AS ENUM('role_changed', 'account_suspended', 'account_reactivated', 'role_and_status_changed');--> statement-breakpoint
CREATE TABLE "admin_audit_logs" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"actor_id" uuid,
	"target_user_id" uuid,
	"action" "admin_audit_action" NOT NULL,
	"previous_role" "user_role" NOT NULL,
	"new_role" "user_role" NOT NULL,
	"previous_is_active" boolean NOT NULL,
	"new_is_active" boolean NOT NULL,
	"reason" text,
	"actor_name_snapshot" text NOT NULL,
	"actor_email_snapshot" "citext" NOT NULL,
	"target_name_snapshot" text NOT NULL,
	"target_email_snapshot" "citext" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "admin_audit_logs_reason_length" CHECK ("admin_audit_logs"."reason" is null or (length(btrim("admin_audit_logs"."reason")) > 0 and length("admin_audit_logs"."reason") <= 500)),
	CONSTRAINT "admin_audit_logs_has_change" CHECK ("admin_audit_logs"."previous_role" <> "admin_audit_logs"."new_role" or "admin_audit_logs"."previous_is_active" <> "admin_audit_logs"."new_is_active")
);
--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_actor_id_users_id_fk" FOREIGN KEY ("actor_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "admin_audit_logs" ADD CONSTRAINT "admin_audit_logs_target_user_id_users_id_fk" FOREIGN KEY ("target_user_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_audit_logs_created_at_idx" ON "admin_audit_logs" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_target_created_idx" ON "admin_audit_logs" USING btree ("target_user_id","created_at","id");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_actor_id_idx" ON "admin_audit_logs" USING btree ("actor_id");--> statement-breakpoint
CREATE INDEX "admin_audit_logs_action_idx" ON "admin_audit_logs" USING btree ("action");