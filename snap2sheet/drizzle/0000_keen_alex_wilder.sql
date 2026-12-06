CREATE TABLE "receipts" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"visitor_id" uuid NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"image_key" text,
	"image_deleted_at" timestamp with time zone,
	"extracted" jsonb NOT NULL,
	"data" jsonb NOT NULL,
	"flags" jsonb NOT NULL,
	"extraction_flags" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"prompt_version" text NOT NULL,
	"model" text NOT NULL,
	"input_tokens" integer DEFAULT 0 NOT NULL,
	"output_tokens" integer DEFAULT 0 NOT NULL,
	"cost_micros" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	"confirmed_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "spend_monthly" (
	"month" text PRIMARY KEY NOT NULL,
	"cost_micros" bigint DEFAULT 0 NOT NULL,
	"extractions" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE "usage_daily" (
	"visitor_id" uuid NOT NULL,
	"day" date NOT NULL,
	"uploads" integer DEFAULT 0 NOT NULL,
	CONSTRAINT "usage_daily_visitor_id_day_pk" PRIMARY KEY("visitor_id","day")
);
--> statement-breakpoint
CREATE TABLE "visitors" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "receipts" ADD CONSTRAINT "receipts_visitor_id_visitors_id_fk" FOREIGN KEY ("visitor_id") REFERENCES "public"."visitors"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "receipts_visitor_idx" ON "receipts" USING btree ("visitor_id","created_at");--> statement-breakpoint
CREATE INDEX "receipts_image_idx" ON "receipts" USING btree ("created_at");