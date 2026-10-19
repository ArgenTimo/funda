CREATE TABLE "action_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kind" text NOT NULL,
	"device_hash" text NOT NULL,
	"ip_hash" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "action_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE INDEX "action_log_device_idx" ON "action_log" USING btree ("kind","device_hash","created_at");--> statement-breakpoint
CREATE INDEX "action_log_ip_idx" ON "action_log" USING btree ("kind","ip_hash","created_at");