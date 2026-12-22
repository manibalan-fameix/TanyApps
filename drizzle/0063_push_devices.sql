CREATE TABLE "push_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"subscription_enc" text NOT NULL,
	"endpoint_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_devices" ADD CONSTRAINT "push_devices_member_fk" FOREIGN KEY ("dealer_id","user_id") REFERENCES "public"."dealer_users"("dealer_id","user_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "push_devices_endpoint_uq" ON "push_devices" USING btree ("dealer_id","endpoint_hash");--> statement-breakpoint
CREATE INDEX "push_devices_hash_idx" ON "push_devices" USING btree ("endpoint_hash");