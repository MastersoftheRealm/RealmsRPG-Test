-- Buckets, storage.objects policies and supabase_realtime membership.
-- Get the dump with: git show 47902823:sql/schema/0000_baseline_2026-12-01.sql > dump.sql
-- dump sha256: 30b57618d69da420245baba2fa0e312db276e034e5de55ef483867283809b3a7
-- sha256 of scripts/fixtures/catalog-export-2026-12-15.sha256: 1f73d73a1f576abcd6912fda292b8b563e97176f2824c4468d99de883712594a
-- Bucket rows are the Dec 15 catalog export. Policies are the dump statements
-- for storage.objects, checked against the 8 export policy names.
-- No GRANT or REVOKE on storage objects.

INSERT INTO storage.buckets (id, name, "public", file_size_limit, allowed_mime_types, created_at, updated_at)
VALUES
  ('codex-art', 'codex-art', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp']::text[], '2026-07-02T03:18:31.652679+00:00', '2026-07-02T03:18:31.652679+00:00'),
  ('portraits', 'portraits', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp']::text[], '2026-02-07T18:49:58.278911+00:00', '2026-02-07T18:49:58.278911+00:00'),
  ('profile-pictures', 'profile-pictures', true, 5242880, ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp']::text[], '2026-02-07T18:50:12.749179+00:00', '2026-02-07T18:50:12.749179+00:00'),
  ('vtt-maps', 'vtt-maps', false, 26214400, ARRAY['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp', 'image/svg+xml']::text[], '2026-07-09T12:46:31.718329+00:00', '2026-07-09T12:46:31.718329+00:00')
ON CONFLICT (id) DO UPDATE SET
  name = EXCLUDED.name,
  "public" = EXCLUDED."public",
  file_size_limit = EXCLUDED.file_size_limit,
  allowed_mime_types = EXCLUDED.allowed_mime_types,
  created_at = EXCLUDED.created_at,
  updated_at = EXCLUDED.updated_at;

CREATE POLICY "Users can delete own portraits" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'portraits'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

CREATE POLICY "Users can delete own profile picture" ON storage.objects FOR DELETE TO authenticated USING (((bucket_id = 'profile-pictures'::text) AND (name ~~ ((( SELECT auth.uid() AS uid))::text || '.%'::text)) AND public.auth_can_upload_profile_picture()));

CREATE POLICY "Users can read own portraits" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'portraits'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

CREATE POLICY "Users can read own profile picture" ON storage.objects FOR SELECT TO authenticated USING (((bucket_id = 'profile-pictures'::text) AND (name ~~ ((( SELECT auth.uid() AS uid))::text || '.%'::text))));

CREATE POLICY "Users can update own portraits" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'portraits'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text))) WITH CHECK (((bucket_id = 'portraits'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

CREATE POLICY "Users can update own profile picture" ON storage.objects FOR UPDATE TO authenticated USING (((bucket_id = 'profile-pictures'::text) AND (name ~~ ((( SELECT auth.uid() AS uid))::text || '.%'::text)) AND public.auth_can_upload_profile_picture())) WITH CHECK (((bucket_id = 'profile-pictures'::text) AND (name ~~ ((( SELECT auth.uid() AS uid))::text || '.%'::text)) AND public.auth_can_upload_profile_picture()));

CREATE POLICY "Users can upload own portraits" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'portraits'::text) AND ((storage.foldername(name))[1] = (( SELECT auth.uid() AS uid))::text)));

CREATE POLICY "Users can upload own profile picture" ON storage.objects FOR INSERT TO authenticated WITH CHECK (((bucket_id = 'profile-pictures'::text) AND (name ~~ ((( SELECT auth.uid() AS uid))::text || '.%'::text)) AND public.auth_can_upload_profile_picture()));

DO $publication$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'campaign_rolls'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.campaign_rolls;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'characters'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.characters;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'vtt_actions'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.vtt_actions;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'vtt_scenes'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.vtt_scenes;
  END IF;
  IF NOT EXISTS (
    SELECT 1 FROM pg_publication_tables
    WHERE pubname = 'supabase_realtime' AND schemaname = 'public' AND tablename = 'vtt_tokens'
  ) THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE ONLY public.vtt_tokens;
  END IF;
END
$publication$;
