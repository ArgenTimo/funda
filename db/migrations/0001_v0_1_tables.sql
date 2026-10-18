CREATE TYPE "public"."account_role" AS ENUM('artist', 'venue_admin', 'admin');--> statement-breakpoint
CREATE TYPE "public"."artist_kind" AS ENUM('bar', 'street', 'both');--> statement-breakpoint
CREATE TYPE "public"."event_type" AS ENUM('corporate', 'birthday', 'wedding', 'other');--> statement-breakpoint
CREATE TYPE "public"."inbox_request_status" AS ENUM('new', 'accepted', 'declined', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."learn_request_status" AS ENUM('new', 'learning', 'learned', 'declined');--> statement-breakpoint
CREATE TYPE "public"."owner_kind" AS ENUM('artist', 'venue');--> statement-breakpoint
CREATE TYPE "public"."payout_method_type" AS ENUM('mp_link', 'alias_cvu', 'paypal', 'other');--> statement-breakpoint
CREATE TYPE "public"."payout_mode" AS ENUM('artist_direct', 'via_venue');--> statement-breakpoint
CREATE TYPE "public"."performance_source" AS ENUM('booking', 'manual', 'street_checkin');--> statement-breakpoint
CREATE TYPE "public"."performance_status" AS ENUM('scheduled', 'live', 'ended', 'cancelled');--> statement-breakpoint
CREATE TYPE "public"."queue_origin" AS ENUM('setlist', 'vote', 'request');--> statement-breakpoint
CREATE TYPE "public"."queue_state" AS ENUM('queued', 'playing', 'played', 'skipped');--> statement-breakpoint
CREATE TYPE "public"."review_author_kind" AS ENUM('listener', 'venue');--> statement-breakpoint
CREATE TYPE "public"."settlement_status" AS ENUM('open', 'paid_out', 'confirmed', 'disputed');--> statement-breakpoint
CREATE TYPE "public"."short_link_target" AS ENUM('artist_live', 'artist_profile', 'artist_venues', 'artist_event', 'venue_tip');--> statement-breakpoint
CREATE TYPE "public"."song_request_status" AS ENUM('pending', 'accepted', 'declined', 'paid_claimed', 'paid_confirmed', 'played', 'not_played');--> statement-breakpoint
CREATE TYPE "public"."theme" AS ENUM('system', 'light', 'dark');--> statement-breakpoint
CREATE TYPE "public"."tip_receiver_kind" AS ENUM('artist', 'venue_for_artist', 'venue');--> statement-breakpoint
CREATE TYPE "public"."tip_status" AS ENUM('claimed', 'confirmed', 'rejected');--> statement-breakpoint
CREATE TYPE "public"."venue_note_status" AS ENUM('none', 'card_given', 'requested', 'played');--> statement-breakpoint
CREATE TABLE "account" (
	"id" uuid PRIMARY KEY NOT NULL,
	"email" text NOT NULL,
	"role" "account_role" DEFAULT 'artist' NOT NULL,
	"locale" text,
	"theme" "theme" DEFAULT 'system' NOT NULL,
	"modules" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"disabled_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "account_email_unique" UNIQUE("email")
);
--> statement-breakpoint
ALTER TABLE "account" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "artist" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"account_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"display_name" text NOT NULL,
	"tagline" text,
	"bio" text,
	"photo_url" text,
	"video_url" text,
	"socials" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"accent_color" text,
	"kind" "artist_kind" DEFAULT 'bar' NOT NULL,
	"terms_text" text,
	"rates" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"visible_to_venues" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artist_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "artist" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "artist_venue_note" (
	"artist_id" uuid NOT NULL,
	"venue_id" uuid NOT NULL,
	"status" "venue_note_status" DEFAULT 'none' NOT NULL,
	"note" text,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "artist_venue_note_artist_id_venue_id_pk" PRIMARY KEY("artist_id","venue_id")
);
--> statement-breakpoint
ALTER TABLE "artist_venue_note" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "payout_method" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_kind" "owner_kind" NOT NULL,
	"owner_id" uuid NOT NULL,
	"type" "payout_method_type" NOT NULL,
	"label" text NOT NULL,
	"value" text NOT NULL,
	"currency" text NOT NULL,
	"enabled" boolean DEFAULT true NOT NULL,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "payout_method" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "venue" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"slug" text NOT NULL,
	"name" text NOT NULL,
	"lat" double precision,
	"lng" double precision,
	"address" text,
	"city" text,
	"country" text,
	"claimed_by_account_id" uuid,
	"has_live_music" boolean DEFAULT true NOT NULL,
	"logo_url" text,
	"accent_color" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "venue_slug_unique" UNIQUE("slug")
);
--> statement-breakpoint
ALTER TABLE "venue" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "performance" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artist_id" uuid NOT NULL,
	"venue_id" uuid,
	"lat" double precision,
	"lng" double precision,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"status" "performance_status" DEFAULT 'scheduled' NOT NULL,
	"current_song_id" uuid,
	"source" "performance_source" DEFAULT 'manual' NOT NULL,
	"payout_mode" "payout_mode" DEFAULT 'artist_direct' NOT NULL,
	"payout_venue_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "performance" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "queue_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"performance_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"position" integer NOT NULL,
	"origin" "queue_origin" DEFAULT 'setlist' NOT NULL,
	"request_id" uuid,
	"state" "queue_state" DEFAULT 'queued' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "queue_item" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "song" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artist_id" uuid NOT NULL,
	"title" text NOT NULL,
	"original_artist" text,
	"key" text,
	"duration_sec" integer,
	"lyrics_chords" text,
	"spotify_url" text,
	"requestable" boolean DEFAULT true NOT NULL,
	"min_request_amount_usd" bigint,
	"sort" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "song" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "song_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"performance_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"amount_usd" bigint NOT NULL,
	"amount_local" bigint NOT NULL,
	"local_currency" text NOT NULL,
	"fx_fetched_at" timestamp with time zone,
	"comment" text,
	"contact" text,
	"device_hash" text NOT NULL,
	"status_token_hash" text NOT NULL,
	"status" "song_request_status" DEFAULT 'pending' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "song_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "vote" (
	"performance_id" uuid NOT NULL,
	"song_id" uuid NOT NULL,
	"device_hash" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "vote" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "fx_rate" (
	"currency" text NOT NULL,
	"rate_type" text NOT NULL,
	"rate_to_usd" numeric(20, 8) NOT NULL,
	"source" text NOT NULL,
	"fetched_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fx_rate_currency_rate_type_fetched_at_pk" PRIMARY KEY("currency","rate_type","fetched_at")
);
--> statement-breakpoint
ALTER TABLE "fx_rate" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "settlement" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"performance_id" uuid NOT NULL,
	"venue_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"total_local" bigint NOT NULL,
	"currency" text NOT NULL,
	"status" "settlement_status" DEFAULT 'open' NOT NULL,
	"paid_out_at" timestamp with time zone,
	"artist_confirmed_at" timestamp with time zone,
	"note" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "settlement" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "tip" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"performance_id" uuid,
	"receiver_kind" "tip_receiver_kind" NOT NULL,
	"artist_id" uuid,
	"venue_id" uuid,
	"amount" bigint NOT NULL,
	"currency" text NOT NULL,
	"amount_usd" bigint NOT NULL,
	"amount_local" bigint NOT NULL,
	"local_currency" text NOT NULL,
	"fx_fetched_at" timestamp with time zone,
	"comment" text,
	"contact" text,
	"device_hash" text NOT NULL,
	"status" "tip_status" DEFAULT 'claimed' NOT NULL,
	"confirmed_by_account_id" uuid,
	"show_publicly" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "tip" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "availability_slot" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artist_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone NOT NULL,
	"recurring_rule" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "availability_slot" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "booking_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artist_id" uuid NOT NULL,
	"venue_id" uuid,
	"venue_name" text NOT NULL,
	"contact" text NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"message" text,
	"device_hash" text,
	"status" "inbox_request_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "booking_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "event_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artist_id" uuid NOT NULL,
	"event_type" "event_type" NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"duration_min" integer NOT NULL,
	"city" text NOT NULL,
	"place" text,
	"guests" integer,
	"budget" bigint,
	"currency" text,
	"contact" text NOT NULL,
	"message" text,
	"device_hash" text,
	"status" "inbox_request_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "event_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "learn_request" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"spotify_urls" text[] DEFAULT '{}'::text[] NOT NULL,
	"comment" text,
	"status" "learn_request_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "learn_request" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "review" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"artist_id" uuid NOT NULL,
	"performance_id" uuid,
	"rating" integer NOT NULL,
	"text" text,
	"author_kind" "review_author_kind" DEFAULT 'listener' NOT NULL,
	"device_hash" text,
	"hidden" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_rating_range" CHECK ("review"."rating" between 1 and 5)
);
--> statement-breakpoint
ALTER TABLE "review" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "short_link" (
	"code" text PRIMARY KEY NOT NULL,
	"target_kind" "short_link_target" NOT NULL,
	"target_id" uuid NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "short_link" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "venue_invitation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"venue_id" uuid NOT NULL,
	"artist_id" uuid NOT NULL,
	"starts_at" timestamp with time zone NOT NULL,
	"ends_at" timestamp with time zone,
	"offered_amount" bigint,
	"currency" text,
	"message" text,
	"status" "inbox_request_status" DEFAULT 'new' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "venue_invitation" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_id_users_id_fk" FOREIGN KEY ("id") REFERENCES "auth"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist" ADD CONSTRAINT "artist_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_venue_note" ADD CONSTRAINT "artist_venue_note_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "artist_venue_note" ADD CONSTRAINT "artist_venue_note_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue" ADD CONSTRAINT "venue_claimed_by_account_id_account_id_fk" FOREIGN KEY ("claimed_by_account_id") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance" ADD CONSTRAINT "performance_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance" ADD CONSTRAINT "performance_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance" ADD CONSTRAINT "performance_current_song_id_song_id_fk" FOREIGN KEY ("current_song_id") REFERENCES "public"."song"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "performance" ADD CONSTRAINT "performance_payout_venue_id_venue_id_fk" FOREIGN KEY ("payout_venue_id") REFERENCES "public"."venue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_item" ADD CONSTRAINT "queue_item_performance_id_performance_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_item" ADD CONSTRAINT "queue_item_song_id_song_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."song"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "queue_item" ADD CONSTRAINT "queue_item_request_id_song_request_id_fk" FOREIGN KEY ("request_id") REFERENCES "public"."song_request"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song" ADD CONSTRAINT "song_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_request" ADD CONSTRAINT "song_request_performance_id_performance_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_request" ADD CONSTRAINT "song_request_song_id_song_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."song"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote" ADD CONSTRAINT "vote_performance_id_performance_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "vote" ADD CONSTRAINT "vote_song_id_song_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."song"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement" ADD CONSTRAINT "settlement_performance_id_performance_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performance"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement" ADD CONSTRAINT "settlement_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "settlement" ADD CONSTRAINT "settlement_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_performance_id_performance_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performance"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_confirmed_by_account_id_account_id_fk" FOREIGN KEY ("confirmed_by_account_id") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "availability_slot" ADD CONSTRAINT "availability_slot_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_request" ADD CONSTRAINT "booking_request_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "booking_request" ADD CONSTRAINT "booking_request_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "event_request" ADD CONSTRAINT "event_request_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn_request" ADD CONSTRAINT "learn_request_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "learn_request" ADD CONSTRAINT "learn_request_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_performance_id_performance_id_fk" FOREIGN KEY ("performance_id") REFERENCES "public"."performance"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "short_link" ADD CONSTRAINT "short_link_created_by_account_id_fk" FOREIGN KEY ("created_by") REFERENCES "public"."account"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_invitation" ADD CONSTRAINT "venue_invitation_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "venue_invitation" ADD CONSTRAINT "venue_invitation_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "performance_artist_starts_idx" ON "performance" USING btree ("artist_id","starts_at");--> statement-breakpoint
CREATE UNIQUE INDEX "performance_one_live_per_artist" ON "performance" USING btree ("artist_id") WHERE "performance"."status" = 'live';--> statement-breakpoint
CREATE INDEX "queue_item_performance_position_idx" ON "queue_item" USING btree ("performance_id","position");--> statement-breakpoint
CREATE UNIQUE INDEX "queue_item_one_playing" ON "queue_item" USING btree ("performance_id") WHERE "queue_item"."state" = 'playing';--> statement-breakpoint
CREATE INDEX "song_artist_sort_idx" ON "song" USING btree ("artist_id","sort");--> statement-breakpoint
CREATE INDEX "song_request_performance_idx" ON "song_request" USING btree ("performance_id","status");--> statement-breakpoint
CREATE INDEX "song_request_device_recent_idx" ON "song_request" USING btree ("device_hash","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "vote_once_per_device" ON "vote" USING btree ("performance_id","song_id","device_hash");--> statement-breakpoint
CREATE UNIQUE INDEX "settlement_one_per_currency" ON "settlement" USING btree ("performance_id","currency");--> statement-breakpoint
CREATE INDEX "tip_performance_idx" ON "tip" USING btree ("performance_id","status");--> statement-breakpoint
CREATE INDEX "tip_device_recent_idx" ON "tip" USING btree ("device_hash","created_at");--> statement-breakpoint
CREATE INDEX "availability_slot_artist_idx" ON "availability_slot" USING btree ("artist_id","starts_at");--> statement-breakpoint
CREATE INDEX "booking_request_artist_idx" ON "booking_request" USING btree ("artist_id","status");--> statement-breakpoint
CREATE INDEX "event_request_artist_idx" ON "event_request" USING btree ("artist_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "review_once_per_device" ON "review" USING btree ("performance_id","device_hash") WHERE "review"."device_hash" is not null and "review"."performance_id" is not null;--> statement-breakpoint
CREATE INDEX "review_artist_idx" ON "review" USING btree ("artist_id","created_at");