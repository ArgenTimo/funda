-- The anonymous read surface (docs/02 "Who can reach the data", docs/03 "Access").
--
-- Base tables: RLS is on (0001) with no policies, and the API roles hold no privileges on them, so
-- the Supabase REST API returns nothing from a base table to anon or a signed-in browser. Server
-- code reads and writes through Drizzle as the owner and checks ownership itself.
REVOKE ALL ON ALL TABLES IN SCHEMA public FROM anon, authenticated;--> statement-breakpoint
REVOKE ALL ON ALL SEQUENCES IN SCHEMA public FROM anon, authenticated;--> statement-breakpoint
-- Tables created by later migrations start without API privileges too.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON TABLES FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE ALL ON SEQUENCES FROM anon, authenticated;--> statement-breakpoint

-- Public views: explicit column lists (never `select *`, never song.lyrics_chords, contact,
-- comment or device_hash), rows filtered to what a stranger may see. They run with the owner's
-- rights; security_barrier keeps the row filters ahead of any caller-supplied predicate.
CREATE VIEW public_artist WITH (security_barrier = true) AS
SELECT a.id, a.slug, a.display_name, a.tagline, a.bio, a.photo_url, a.video_url, a.socials,
       a.accent_color, a.kind, a.terms_text, a.rates, acc.modules
FROM artist a
JOIN account acc ON acc.id = a.account_id
WHERE acc.disabled_at IS NULL;--> statement-breakpoint

CREATE VIEW public_song WITH (security_barrier = true) AS
SELECT s.id, s.artist_id, s.title, s.original_artist, s.key, s.duration_sec, s.spotify_url,
       s.requestable, s.min_request_amount_usd, s.sort
FROM song s
WHERE s.artist_id IN (SELECT id FROM public_artist);--> statement-breakpoint

CREATE VIEW public_performance WITH (security_barrier = true) AS
SELECT p.id, p.artist_id, p.venue_id, p.lat, p.lng, p.starts_at, p.ends_at, p.status,
       p.current_song_id, p.payout_mode, p.payout_venue_id
FROM performance p
WHERE p.status <> 'cancelled'
  AND p.artist_id IN (SELECT id FROM public_artist);--> statement-breakpoint

CREATE VIEW public_queue WITH (security_barrier = true) AS
SELECT q.id, q.performance_id, q.song_id, q.position, q.origin, q.state
FROM queue_item q
WHERE q.performance_id IN (SELECT id FROM public_performance);--> statement-breakpoint

CREATE VIEW public_reviews WITH (security_barrier = true) AS
SELECT r.id, r.artist_id, r.performance_id, r.rating, r.text, r.author_kind, r.created_at
FROM review r
WHERE r.hidden = false
  AND r.artist_id IN (SELECT id FROM public_artist);--> statement-breakpoint

CREATE VIEW public_venue WITH (security_barrier = true) AS
SELECT v.id, v.slug, v.name, v.lat, v.lng, v.address, v.city, v.country, v.has_live_music,
       v.logo_url, v.accent_color
FROM venue v;--> statement-breakpoint

CREATE VIEW public_payout_methods WITH (security_barrier = true) AS
SELECT m.id, m.owner_kind, m.owner_id, m.type, m.label, m.value, m.currency, m.sort
FROM payout_method m
WHERE m.enabled = true
  AND (m.owner_kind = 'venue' OR m.owner_id IN (SELECT id FROM public_artist));--> statement-breakpoint

GRANT SELECT ON public_artist, public_song, public_performance, public_queue, public_reviews,
  public_venue, public_payout_methods TO anon, authenticated;
