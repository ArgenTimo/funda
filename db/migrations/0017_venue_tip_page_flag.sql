-- 0016 cast account.modules->>'venue_tips' to boolean: a flag that is not a boolean would break every
-- anonymous read of public_venue. Compared as jsonb, such a flag reads as off, and a missing one as false.
CREATE OR REPLACE VIEW public_venue WITH (security_barrier = true) AS
SELECT v.id, v.slug, v.name, v.lat, v.lng, v.address, v.city, v.country, v.has_live_music,
       v.logo_url, v.accent_color,
       COALESCE(acc.modules -> 'venue_tips' = 'true'::jsonb, false) AS tip_page
FROM venue v
LEFT JOIN account acc ON acc.id = v.claimed_by_account_id
WHERE v.claimed_by_account_id IS NULL OR acc.disabled_at IS NULL;
