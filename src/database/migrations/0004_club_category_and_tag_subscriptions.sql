CREATE TABLE "user_tag_subscriptions" (
	"user_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	"notify_email" boolean DEFAULT true NOT NULL,
	"subscribed_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_tag_subscriptions_pkey" PRIMARY KEY("user_id","tag_id")
);
--> statement-breakpoint
ALTER TABLE "clubs" ADD COLUMN "category" text;--> statement-breakpoint
ALTER TABLE "user_tag_subscriptions" ADD CONSTRAINT "user_tag_subscriptions_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_tag_subscriptions" ADD CONSTRAINT "user_tag_subscriptions_tag_id_tags_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tags"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "user_tag_subscriptions_tag_id_idx" ON "user_tag_subscriptions" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "clubs_category_idx" ON "clubs" USING btree ("category");--> statement-breakpoint
ALTER TABLE "clubs" ADD CONSTRAINT "clubs_category_non_blank" CHECK ("clubs"."category" IS NULL OR length(btrim("clubs"."category")) > 0);