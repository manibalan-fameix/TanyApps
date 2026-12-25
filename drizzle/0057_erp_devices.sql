CREATE TABLE "erp_device_pairings" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_code" text NOT NULL,
	"device_code_hash" text NOT NULL,
	"device_name" text NOT NULL,
	"os" text DEFAULT '' NOT NULL,
	"agent_version" text DEFAULT '' NOT NULL,
	"ip_hash" text,
	"status" text DEFAULT 'pending' NOT NULL,
	"device_id" uuid,
	"expires_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "erp_device_pairings_user_code_unique" UNIQUE("user_code"),
	CONSTRAINT "erp_device_pairings_device_code_hash_unique" UNIQUE("device_code_hash")
);
--> statement-breakpoint
CREATE TABLE "erp_devices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"connection_id" uuid NOT NULL,
	"name" text NOT NULL,
	"os" text DEFAULT '' NOT NULL,
	"agent_version" text DEFAULT '' NOT NULL,
	"token_hash" text NOT NULL,
	"detected" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"approved_by" text,
	"last_seen_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "erp_devices_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "erp_device_pairings" ADD CONSTRAINT "erp_device_pairings_device_id_erp_devices_id_fk" FOREIGN KEY ("device_id") REFERENCES "public"."erp_devices"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_devices" ADD CONSTRAINT "erp_devices_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "erp_devices" ADD CONSTRAINT "erp_devices_connection_id_erp_connections_id_fk" FOREIGN KEY ("connection_id") REFERENCES "public"."erp_connections"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "erp_devices_dealer_idx" ON "erp_devices" USING btree ("dealer_id");