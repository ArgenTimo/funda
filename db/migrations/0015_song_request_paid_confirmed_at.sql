ALTER TABLE "song_request" ADD COLUMN "paid_confirmed_at" timestamp with time zone;--> statement-breakpoint
-- Requests waiting in paid_confirmed before this column existed: the exact moment is unknown, the creation
-- time stands in. Older requests that went on to played or not_played stay unknown (no show settles before 0015).
UPDATE "song_request" SET "paid_confirmed_at" = "created_at" WHERE "status" = 'paid_confirmed';
