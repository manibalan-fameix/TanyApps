ALTER TYPE "public"."industry" ADD VALUE 'experts';--> statement-breakpoint
CREATE TABLE "appointments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"order_id" uuid,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"busy_until" timestamp with time zone NOT NULL,
	"note" text DEFAULT '' NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"sequence" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "appointments_range_ck" CHECK ("appointments"."ends_at" > "appointments"."starts_at" and "appointments"."busy_until" >= "appointments"."ends_at")
);
--> statement-breakpoint
CREATE TABLE "expert_settings" (
	"dealer_id" uuid PRIMARY KEY NOT NULL,
	"rules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"feed_token_hash" text,
	"feed_token_enc" text,
	"busy_url_enc" text,
	"busy" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"busy_checked_at" timestamp with time zone,
	"busy_error" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "expert_settings_feed_token_hash_unique" UNIQUE("feed_token_hash")
);
--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "expert_settings" ADD CONSTRAINT "expert_settings_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "appointments_order_uq" ON "appointments" USING btree ("order_id");--> statement-breakpoint
CREATE INDEX "appointments_dealer_start_idx" ON "appointments" USING btree ("dealer_id","starts_at");--> statement-breakpoint
-- Two active bookings of one business can never hold the same time, however many people book at once. Added by hand: drizzle cannot describe it.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "appointments" ADD CONSTRAINT "appointments_no_overlap_ex" EXCLUDE USING gist ("dealer_id" WITH =, tstzrange("starts_at", "busy_until") WITH &&) WHERE ("is_active" AND "order_id" IS NOT NULL);
