-- DRAFT. Not applied. Needs Kadin's explicit OK and a restore-tested PostgreSQL 17 pg_dump taken first, and only after the code is deployed.
--
-- user_species height/weight: copy JSON number payload keys into scalar columns, then strip the keys.
-- Does not touch codex_species. Run only after the app writes ave_hgt_cm / ave_wgt_kg on save.

BEGIN;

UPDATE public.user_species
SET
  ave_hgt_cm = CASE
    WHEN ave_hgt_cm IS NULL
      AND jsonb_typeof(payload -> 'ave_height') = 'number'
    THEN (payload ->> 'ave_height')::numeric
    ELSE ave_hgt_cm
  END,
  ave_wgt_kg = CASE
    WHEN ave_wgt_kg IS NULL
      AND jsonb_typeof(payload -> 'ave_weight') = 'number'
    THEN (payload ->> 'ave_weight')::numeric
    ELSE ave_wgt_kg
  END,
  payload = payload - 'ave_height' - 'ave_weight'
WHERE
  (ave_hgt_cm IS NULL AND jsonb_typeof(payload -> 'ave_height') = 'number')
  OR (ave_wgt_kg IS NULL AND jsonb_typeof(payload -> 'ave_weight') = 'number');

COMMIT;

-- Rollback (explicit OK + backup only): restore payload keys from columns; do not null columns.
-- UPDATE public.user_species
-- SET payload = payload
--   || CASE
--     WHEN ave_hgt_cm IS NOT NULL AND NOT (payload ? 'ave_height')
--     THEN jsonb_build_object('ave_height', to_jsonb(ave_hgt_cm))
--     ELSE '{}'::jsonb
--   END
--   || CASE
--     WHEN ave_wgt_kg IS NOT NULL AND NOT (payload ? 'ave_weight')
--     THEN jsonb_build_object('ave_weight', to_jsonb(ave_wgt_kg))
--     ELSE '{}'::jsonb
--   END
-- WHERE ave_hgt_cm IS NOT NULL OR ave_wgt_kg IS NOT NULL;