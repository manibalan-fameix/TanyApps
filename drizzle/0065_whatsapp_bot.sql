CREATE TABLE "whatsapp_bots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"settings" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"rules" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"last_reply_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "whatsapp_message_templates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"dealer_id" uuid NOT NULL,
	"name" text NOT NULL,
	"category" text DEFAULT 'utility' NOT NULL,
	"language" text DEFAULT 'en' NOT NULL,
	"content" jsonb NOT NULL,
	"starter_key" text,
	"meta_template_id" text,
	"status" text DEFAULT 'draft' NOT NULL,
	"rejection_reason" text,
	"last_sent_at" timestamp with time zone,
	"last_sent_count" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "notification_optins" ADD COLUMN "offers_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "notification_optins" ADD COLUMN "recipient_enc" text;--> statement-breakpoint
ALTER TABLE "whatsapp_bots" ADD CONSTRAINT "whatsapp_bots_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "whatsapp_message_templates" ADD CONSTRAINT "whatsapp_message_templates_dealer_id_dealers_id_fk" FOREIGN KEY ("dealer_id") REFERENCES "public"."dealers"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_bots_dealer_uq" ON "whatsapp_bots" USING btree ("dealer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "whatsapp_message_templates_name_uq" ON "whatsapp_message_templates" USING btree ("dealer_id","name","language");