-- A disabled account disappears from every public view (docs/03): 0002 applied that to artists
-- only. A venue whose admin is disabled, and that venue's payout methods, now disappear too.
-- Unclaimed venues (created by the admin) stay public.
CREATE OR REPLACE VIEW public_venue WITH (security_barrier = true) AS
SELECT v.id, v.slug, v.name, v.lat, v.lng, v.address, v.city, v.country, v.has_live_music,
       v.logo_url, v.accent_color
FROM venue v
LEFT JOIN account acc ON acc.id = v.claimed_by_account_id
WHERE v.claimed_by_account_id IS NULL OR acc.disabled_at IS NULL;--> statement-breakpoint

CREATE OR REPLACE VIEW public_payout_methods WITH (security_barrier = true) AS
SELECT m.id, m.owner_kind, m.owner_id, m.type, m.label, m.value, m.currency, m.sort
FROM payout_method m
WHERE m.enabled = true
  AND (
    (m.owner_kind = 'artist' AND m.owner_id IN (SELECT id FROM public_artist))
    OR (m.owner_kind = 'venue' AND m.owner_id IN (SELECT id FROM public_venue))
  );--> statement-breakpoint

-- Functions added to public later are not callable through /rest/v1/rpc with the anon key unless a
-- migration grants it on purpose. Supabase grants EXECUTE to anon and authenticated per schema, and
-- Postgres grants it to PUBLIC globally; a per-schema rule cannot remove a global one, so both go.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;--> statement-breakpoint
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
