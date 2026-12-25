CREATE TABLE "vendor_otp_blocks" (
	"phone" text PRIMARY KEY NOT NULL,
	"blocked_by" text NOT NULL,
	"blocked_at" timestamp with time zone DEFAULT now() NOT NULL
);
