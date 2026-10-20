-- The venue's own tip page (docs/05 "Venue's own tips"): open only for a venue someone runs, with the
-- venue_tips module on, because its tips are confirmed by the venue admin and nobody else. The flag
-- is all a stranger learns about the account; the column goes last so the view can be replaced in place.
CREATE OR REPLACE VIEW public_venue WITH (security_barrier = true) AS
SELECT v.id, v.slug, v.name, v.lat, v.lng, v.address, v.city, v.country, v.has_live_music,
       v.logo_url, v.accent_color,
       (acc.id IS NOT NULL AND (acc.modules ->> 'venue_tips')::boolean IS TRUE) AS tip_page
FROM venue v
LEFT JOIN account acc ON acc.id = v.claimed_by_account_id
WHERE v.claimed_by_account_id IS NULL OR acc.disabled_at IS NULL;
