ALTER TABLE "song_request" DROP CONSTRAINT "song_request_song_id_song_id_fk";
--> statement-breakpoint
ALTER TABLE "tip" DROP CONSTRAINT "tip_artist_id_artist_id_fk";
--> statement-breakpoint
ALTER TABLE "tip" DROP CONSTRAINT "tip_venue_id_venue_id_fk";
--> statement-breakpoint
ALTER TABLE "song_request" ADD CONSTRAINT "song_request_song_id_song_id_fk" FOREIGN KEY ("song_id") REFERENCES "public"."song"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_artist_id_artist_id_fk" FOREIGN KEY ("artist_id") REFERENCES "public"."artist"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_venue_id_venue_id_fk" FOREIGN KEY ("venue_id") REFERENCES "public"."venue"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "song_request" ADD CONSTRAINT "song_request_amounts_non_negative" CHECK ("song_request"."amount" >= 0 and "song_request"."amount_usd" >= 0 and "song_request"."amount_local" >= 0);--> statement-breakpoint
ALTER TABLE "settlement" ADD CONSTRAINT "settlement_total_non_negative" CHECK ("settlement"."total_local" >= 0);--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_amounts_non_negative" CHECK ("tip"."amount" >= 0 and "tip"."amount_usd" >= 0 and "tip"."amount_local" >= 0);--> statement-breakpoint
ALTER TABLE "tip" ADD CONSTRAINT "tip_receiver_ids" CHECK (("tip"."receiver_kind" = 'artist' and "tip"."artist_id" is not null)
       or ("tip"."receiver_kind" = 'venue_for_artist' and "tip"."artist_id" is not null and "tip"."venue_id" is not null)
       or ("tip"."receiver_kind" = 'venue' and "tip"."venue_id" is not null));--> statement-breakpoint
ALTER TABLE "review" ADD CONSTRAINT "review_listener_has_device" CHECK ("review"."author_kind" <> 'listener' or "review"."device_hash" is not null);