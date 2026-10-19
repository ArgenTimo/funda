ALTER TABLE "song_request" ADD COLUMN "paid_confirmed_at" timestamp with time zone;--> statement-breakpoint
-- Requests confirmed before this column existed: the exact moment is unknown, the creation time stands in.
UPDATE "song_request" SET "paid_confirmed_at" = "created_at" WHERE "status" = 'paid_confirmed';
