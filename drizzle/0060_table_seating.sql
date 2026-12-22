CREATE TABLE "dining_tables" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"area" text NOT NULL,
	"name" text NOT NULL,
	"seats" integer NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "dining_tables_seats_ck" CHECK ("dining_tables"."seats" between 1 and 50)
);
--> statement-breakpoint
CREATE TABLE "table_holds" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"booking_id" uuid NOT NULL,
	"table_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	CONSTRAINT "table_holds_range_ck" CHECK ("table_holds"."ends_at" > "table_holds"."starts_at")
);
--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "phone_hash" text;--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "code" text;--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "starts_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "ends_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "tables" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "table_bookings" ADD COLUMN "source" text DEFAULT 'guest' NOT NULL;--> statement-breakpoint
ALTER TABLE "dining_tables" ADD CONSTRAINT "dining_tables_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_holds" ADD CONSTRAINT "table_holds_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_holds" ADD CONSTRAINT "table_holds_booking_id_table_bookings_id_fk" FOREIGN KEY ("booking_id") REFERENCES "public"."table_bookings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "table_holds" ADD CONSTRAINT "table_holds_table_id_dining_tables_id_fk" FOREIGN KEY ("table_id") REFERENCES "public"."dining_tables"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "dining_tables_name_uq" ON "dining_tables" USING btree ("dealer_id","name");--> statement-breakpoint
CREATE INDEX "table_holds_dealer_end_idx" ON "table_holds" USING btree ("dealer_id","ends_at");--> statement-breakpoint
CREATE INDEX "table_holds_booking_idx" ON "table_holds" USING btree ("booking_id");--> statement-breakpoint
CREATE UNIQUE INDEX "table_bookings_code_uq" ON "table_bookings" USING btree ("dealer_id","code");--> statement-breakpoint
CREATE INDEX "table_bookings_start_idx" ON "table_bookings" USING btree ("dealer_id","starts_at");--> statement-breakpoint
CREATE INDEX "table_bookings_phone_idx" ON "table_bookings" USING btree ("dealer_id","phone_hash");--> statement-breakpoint
-- Two active bookings can never hold the same table at the same time, however many people book at once. Added by hand: drizzle cannot describe it.
CREATE EXTENSION IF NOT EXISTS btree_gist;--> statement-breakpoint
ALTER TABLE "table_holds" ADD CONSTRAINT "table_holds_no_overlap_ex" EXCLUDE USING gist ("table_id" WITH =, tstzrange("starts_at", "ends_at") WITH &&) WHERE ("is_active");
