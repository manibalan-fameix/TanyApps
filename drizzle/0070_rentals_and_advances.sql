CREATE TABLE "rentals" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"order_id" uuid NOT NULL,
	"item_id" uuid NOT NULL,
	"qty" integer NOT NULL,
	"starts_on" date NOT NULL,
	"return_on" date NOT NULL,
	"free_from" date NOT NULL,
	"is_active" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "rentals_range_ck" CHECK ("rentals"."return_on" >= "rentals"."starts_on" and "rentals"."free_from" > "rentals"."return_on" and "rentals"."qty" between 1 and 20)
);
--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "advance" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "balance_paid_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "orders" ADD COLUMN "rental" jsonb;--> statement-breakpoint
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_order_id_orders_id_fk" FOREIGN KEY ("order_id") REFERENCES "public"."orders"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "rentals" ADD CONSTRAINT "rentals_item_id_menu_items_id_fk" FOREIGN KEY ("item_id") REFERENCES "public"."menu_items"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "rentals_item_days_idx" ON "rentals" USING btree ("dealer_id","item_id","starts_on");--> statement-breakpoint
CREATE INDEX "rentals_order_idx" ON "rentals" USING btree ("order_id");