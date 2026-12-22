-- Pen test fixes (2026-12-17).
--
-- CRITICAL 1: sign_variation() was SECURITY DEFINER and callable by anon and
-- authenticated through /rest/v1/rpc/sign_variation. It never checks the
-- signing token (that check lives in POST /api/sign), so anyone holding the
-- public anon key and a variation id could mark it signed under any name,
-- including after the link expired. Only the service role (used by
-- /api/sign after it verifies the token) may call it now.
--
-- CRITICAL 2: admin_emails had a permissive "using (true)" SELECT policy with
-- no role restriction, so anyone (even signed out) could read the admin
-- list. Permissive policies are OR'd, so the "using (false)" policy beside it
-- did nothing. The admin "view all" policies on other tables read
-- admin_emails as the caller and relied on that open policy; they now use
-- is_admin() (SECURITY DEFINER), which reads the table without needing it.

-- ── Critical 1 ──────────────────────────────────────────────────────────────
REVOKE EXECUTE ON FUNCTION public.sign_variation(uuid, text, text, inet, text, text)
  FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.sign_variation(uuid, text, text, inet, text, text)
  TO service_role;

-- ── Critical 2 ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Allow authenticated users to read" ON public.admin_emails;

DROP POLICY IF EXISTS "Admins can view all contractors" ON public.contractors;
CREATE POLICY "Admins can view all contractors" ON public.contractors
  FOR SELECT TO authenticated
  USING (public.is_admin() OR auth.uid() = id);

DROP POLICY IF EXISTS "Admins can view all jobs" ON public.jobs;
CREATE POLICY "Admins can view all jobs" ON public.jobs
  FOR SELECT TO authenticated
  USING (public.is_admin() OR auth.uid() = contractor_id);

DROP POLICY IF EXISTS "Admins can view all variations" ON public.variations;
CREATE POLICY "Admins can view all variations" ON public.variations
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR auth.uid() = (SELECT jobs.contractor_id FROM public.jobs WHERE jobs.id = variations.job_id)
  );

DROP POLICY IF EXISTS "Admins can view all signatures" ON public.signatures;
CREATE POLICY "Admins can view all signatures" ON public.signatures
  FOR SELECT TO authenticated
  USING (
    public.is_admin()
    OR auth.uid() = (
      SELECT j.contractor_id
      FROM public.variations v JOIN public.jobs j ON j.id = v.job_id
      WHERE v.id = signatures.variation_id
    )
  );

-- ── Function hardening ──────────────────────────────────────────────────────
-- Trigger functions run when their trigger fires regardless of EXECUTE grants;
-- nobody needs to call them over the API.
REVOKE EXECUTE ON FUNCTION public.audit_on_signature_created()   FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_new_user()              FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prevent_delete_of_signed_job() FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.prevent_orphaning_login()      FROM PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION public.handle_updated_at()            FROM PUBLIC, anon, authenticated;

-- Unused by the app; leaked whether a token was live to anyone.
REVOKE EXECUTE ON FUNCTION public.verify_signature_token(uuid)   FROM PUBLIC, anon, authenticated;
-- Maintenance only.
REVOKE EXECUTE ON FUNCTION public.cleanup_expired_csrf_tokens()  FROM PUBLIC, anon, authenticated;

-- Signed-in only. /api/sign verifies CSRF with the service role.
REVOKE EXECUTE ON FUNCTION public.is_admin() FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.is_admin() TO authenticated;
REVOKE EXECUTE ON FUNCTION public.verify_and_mark_csrf_token(text, uuid) FROM PUBLIC, anon;
GRANT  EXECUTE ON FUNCTION public.verify_and_mark_csrf_token(text, uuid) TO authenticated;

-- get_variation_by_token stays callable by anon: the public /sign/[token] page
-- needs it, and it only returns a row to someone holding the secret token.

-- Fixed search_path so a caller can't shadow tables or functions these run.
-- extensions is included because sign_variation uses pgcrypto's digest().
ALTER FUNCTION public.cleanup_expired_csrf_tokens()                               SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.is_admin()                                                  SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.handle_updated_at()                                         SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.handle_new_user()                                           SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.verify_signature_token(uuid)                                SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.audit_on_signature_created()                                SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.get_variation_by_token(uuid)                                SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.sign_variation(uuid, text, text, inet, text, text)          SET search_path = public, extensions, pg_temp;
ALTER FUNCTION public.verify_and_mark_csrf_token(text, uuid)                      SET search_path = public, extensions, pg_temp;

-- ── Photo storage ───────────────────────────────────────────────────────────
-- No size or type limit meant any file (HTML, huge uploads) could go into a
-- public bucket. 10 MB covers phone photos.
UPDATE storage.buckets
SET file_size_limit = 10485760,
    allowed_mime_types = ARRAY['image/jpeg','image/png','image/webp','image/heic','image/heif','image/gif']
WHERE id = 'variation-photos';

-- Uploads and listing are limited to the caller's own folder
-- (<user id>/<job id>/<file>, as the new-variation page writes them).
DROP POLICY IF EXISTS "Contractors can upload photos with active subscription" ON storage.objects;
CREATE POLICY "Contractors can upload photos with active subscription" ON storage.objects
  FOR INSERT TO authenticated
  WITH CHECK (
    bucket_id = 'variation-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
    AND public.has_active_subscription()
  );

DROP POLICY IF EXISTS "Contractors can view own photos" ON storage.objects;
CREATE POLICY "Contractors can view own photos" ON storage.objects
  FOR SELECT TO authenticated
  USING (
    bucket_id = 'variation-photos'
    AND (storage.foldername(name))[1] = auth.uid()::text
  );
