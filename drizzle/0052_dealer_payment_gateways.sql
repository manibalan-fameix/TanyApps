CREATE TABLE IF NOT EXISTS "dealer_payment_gateways" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"provider" text DEFAULT 'razorpay' NOT NULL,
	"key_id" text NOT NULL,
	"secret_enc" text NOT NULL,
	"webhook_secret_enc" text,
	"status" text DEFAULT 'connected' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dealer_payment_gateways_dealer_uq" UNIQUE("dealer_id")
);
--> statement-breakpoint
DO $$ BEGIN
 ALTER TABLE "dealer_payment_gateways" ADD CONSTRAINT "dealer_payment_gateways_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;
EXCEPTION WHEN duplicate_object THEN null;
END $$;
