-- The fixed fee is kept when an artist switches to "for tips" or "free" (so switching back does not
-- lose it), but strangers see it only in "fixed" mode. Same columns as 0002.
CREATE OR REPLACE VIEW public_artist WITH (security_barrier = true) AS
SELECT a.id, a.slug, a.display_name, a.tagline, a.bio, a.photo_url, a.video_url, a.socials,
       a.accent_color, a.kind, a.terms_text,
       CASE WHEN a.rates->>'bar_gig_mode' = 'fixed' THEN a.rates ELSE a.rates - 'bar_gig' END AS rates,
       acc.modules
FROM artist a
JOIN account acc ON acc.id = a.account_id
WHERE acc.disabled_at IS NULL;
