-- Rates become a free list the artist writes (lib/domain/rates.ts): { items: [...], note }. The old
-- fixed fields turn into at most two items. A bar fee that was kept while "for tips" or "free" is
-- dropped: an item now says exactly what it is.
UPDATE artist
SET rates = jsonb_strip_nulls(jsonb_build_object(
  'note', rates->'note',
  'items',
    CASE WHEN rates ? 'bar_gig_mode' THEN jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'label', 'Bar gig',
      'kind', CASE rates->>'bar_gig_mode' WHEN 'fixed' THEN 'fixed' WHEN 'free' THEN 'thanks' ELSE 'tips' END,
      'amount', CASE WHEN rates->>'bar_gig_mode' = 'fixed' THEN rates->'bar_gig' END,
      'currency', CASE WHEN rates->>'bar_gig_mode' = 'fixed' THEN rates->'currency' END
    )) ELSE '[]'::jsonb END
    ||
    CASE WHEN rates ? 'private_event_per_hour' THEN jsonb_build_array(jsonb_build_object(
      'id', gen_random_uuid()::text,
      'label', 'Private event',
      'kind', 'per_hour',
      'amount', rates->'private_event_per_hour',
      'currency', rates->'currency'
    )) ELSE '[]'::jsonb END
))
WHERE NOT rates ? 'items';--> statement-breakpoint

-- Listeners never see rates; bars see them only when the artist turned "show to bars" on (docs/08).
-- Same columns as 0007.
CREATE OR REPLACE VIEW public_artist WITH (security_barrier = true) AS
SELECT a.id, a.slug, a.display_name, a.tagline, a.bio, a.photo_url, a.video_url, a.socials,
       a.accent_color, a.kind, a.terms_text,
       CASE WHEN a.visible_to_venues THEN a.rates END AS rates,
       acc.modules
FROM artist a
JOIN account acc ON acc.id = a.account_id
WHERE acc.disabled_at IS NULL;--> statement-breakpoint

-- The account holder's name travels with the details, so a listener paying into a friend's account
-- is not surprised by the name the bank shows. Same columns as 0004, one more at the end.
CREATE OR REPLACE VIEW public_payout_methods WITH (security_barrier = true) AS
SELECT m.id, m.owner_kind, m.owner_id, m.type, m.label, m.value, m.currency, m.sort, m.holder_name
FROM payout_method m
WHERE m.enabled = true
  AND (
    (m.owner_kind = 'artist' AND m.owner_id IN (SELECT id FROM public_artist))
    OR (m.owner_kind = 'venue' AND m.owner_id IN (SELECT id FROM public_venue))
  );
