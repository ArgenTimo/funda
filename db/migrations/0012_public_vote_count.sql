-- "Popular tonight" (docs/01): how many devices asked for each song in a show that a stranger may
-- see. Counts only: never a device hash. Same filter as public_queue.
CREATE VIEW public_vote_count WITH (security_barrier = true) AS
SELECT v.performance_id, v.song_id, count(*)::int AS votes
FROM vote v
WHERE v.performance_id IN (SELECT id FROM public_performance)
GROUP BY v.performance_id, v.song_id;--> statement-breakpoint

GRANT SELECT ON public_vote_count TO anon, authenticated;
