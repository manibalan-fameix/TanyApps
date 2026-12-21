CREATE TABLE "brand_branches" (
	"dealer_id" uuid PRIMARY KEY NOT NULL,
	"brand_id" uuid NOT NULL,
	"name" text NOT NULL,
	"is_main" boolean DEFAULT false NOT NULL,
	"verified_phone" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "brands" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"industry" "industry" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "brand_branches" ADD CONSTRAINT "brand_branches_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "brand_branches" ADD CONSTRAINT "brand_branches_brand_id_brands_id_fk" FOREIGN KEY ("brand_id") REFERENCES "public"."brands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "brand_branches_brand_idx" ON "brand_branches" USING btree ("brand_id");--> statement-breakpoint
CREATE UNIQUE INDEX "brand_branches_name_uq" ON "brand_branches" USING btree ("brand_id",lower("name"));--> statement-breakpoint
CREATE UNIQUE INDEX "brand_branches_main_uq" ON "brand_branches" USING btree ("brand_id") WHERE "brand_branches"."is_main";