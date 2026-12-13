CREATE TABLE "drops" (
	"id" text PRIMARY KEY NOT NULL,
	"title" text NOT NULL,
	"audio_key" text NOT NULL,
	"status" text DEFAULT 'processing' NOT NULL,
	"duration_ms" integer,
	"peaks" jsonb,
	"error" text,
	"size_bytes" integer NOT NULL,
	"ip_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"processed_at" timestamp with time zone,
	CONSTRAINT "drops_status_check" CHECK ("drops"."status" in ('processing', 'ready', 'failed'))
);
--> statement-breakpoint
CREATE INDEX "drops_status_created_idx" ON "drops" USING btree ("status","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "drops_ip_created_idx" ON "drops" USING btree ("ip_hash","created_at");