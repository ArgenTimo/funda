-- Archived songs leave every public surface (docs/03): same columns as 0002, one more row filter.
CREATE OR REPLACE VIEW public_song WITH (security_barrier = true) AS
SELECT s.id, s.artist_id, s.title, s.original_artist, s.key, s.duration_sec, s.spotify_url,
       s.requestable, s.min_request_amount_usd, s.sort
FROM song s
WHERE s.archived_at IS NULL
  AND s.artist_id IN (SELECT id FROM public_artist);
