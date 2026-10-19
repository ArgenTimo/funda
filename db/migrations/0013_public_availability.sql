-- Free slots on the booking page (docs/01 "Venue — booking page"): when the artist is open to play.
-- Times only: nothing about who asked for them. Same artist filter as the other public views.
CREATE VIEW public_availability WITH (security_barrier = true) AS
SELECT s.id, s.artist_id, s.starts_at, s.ends_at, s.recurring_rule
FROM availability_slot s
WHERE s.artist_id IN (SELECT id FROM public_artist);--> statement-breakpoint

GRANT SELECT ON public_availability TO anon, authenticated;
