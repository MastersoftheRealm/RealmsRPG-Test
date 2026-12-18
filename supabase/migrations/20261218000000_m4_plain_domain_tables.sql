-- M4 Wave 1: plain domain tables rules_releases + action_receipts (ClickUp 1dfe8wf68eg).
-- Additive expand only; zero new JSONB gameplay columns.

CREATE TABLE IF NOT EXISTS public.rules_releases (
  version text PRIMARY KEY,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'released', 'withdrawn')),
  parent_version text REFERENCES public.rules_releases(version),
  accept_or_defer_enabled boolean NOT NULL DEFAULT false,
  numeric_diff_count integer NOT NULL DEFAULT 0 CHECK (numeric_diff_count >= 0),
  rules_checksum text,
  notes text,
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  released_at timestamptz,
  CONSTRAINT rules_releases_released_at_required CHECK (status <> 'released' OR released_at IS NOT NULL)
);

COMMENT ON TABLE public.rules_releases IS 'Released rules version catalog (zero JSONB); service_role writes, clients read released rows only.';

CREATE TABLE IF NOT EXISTS public.action_receipts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  action_kind text NOT NULL,
  idempotency_key text NOT NULL,
  target_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, action_kind, idempotency_key)
);

COMMENT ON TABLE public.action_receipts IS 'Append-only idempotency receipts per user/action (zero JSONB).';

INSERT INTO public.rules_releases (version, status, accept_or_defer_enabled, numeric_diff_count, notes, released_at)
VALUES (
  'soc-v1',
  'released',
  false,
  0,
  'Standard of Creation v1 baseline release',
  now()
)
ON CONFLICT (version) DO NOTHING;

ALTER TABLE public.rules_releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.action_receipts ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Anyone can read released rules releases" ON public.rules_releases;
CREATE POLICY "Anyone can read released rules releases"
  ON public.rules_releases FOR SELECT TO anon, authenticated
  USING (status = 'released');

DROP POLICY IF EXISTS "Users can read own action receipts" ON public.action_receipts;
CREATE POLICY "Users can read own action receipts"
  ON public.action_receipts FOR SELECT TO authenticated
  USING (user_id = auth.uid());

DROP POLICY IF EXISTS "Users can insert own action receipts" ON public.action_receipts;
CREATE POLICY "Users can insert own action receipts"
  ON public.action_receipts FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

REVOKE ALL ON public.rules_releases, public.action_receipts FROM PUBLIC, anon, authenticated, service_role;

GRANT SELECT ON public.rules_releases TO anon, authenticated;
GRANT ALL ON public.rules_releases TO service_role;

GRANT SELECT, INSERT ON public.action_receipts TO authenticated;
GRANT ALL ON public.action_receipts TO service_role;