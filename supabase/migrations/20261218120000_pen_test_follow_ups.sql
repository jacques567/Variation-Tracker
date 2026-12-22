-- Pen test follow-ups (2026-12-18). Builds on 20261217120000_pen_test_fixes.

-- ── Admin "view all" policies: evaluate is_admin() once per query ──────────
-- Wrapping the call in a sub-select lets Postgres run it once and reuse the
-- answer, instead of once per row. Same results; faster as tables grow.
-- https://supabase.com/docs/guides/database/postgres/row-level-security#call-functions-with-select

DROP POLICY IF EXISTS "Admins can view all contractors" ON public.contractors;
CREATE POLICY "Admins can view all contractors" ON public.contractors
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR auth.uid() = id);

DROP POLICY IF EXISTS "Admins can view all jobs" ON public.jobs;
CREATE POLICY "Admins can view all jobs" ON public.jobs
  FOR SELECT TO authenticated
  USING ((SELECT public.is_admin()) OR auth.uid() = contractor_id);

DROP POLICY IF EXISTS "Admins can view all variations" ON public.variations;
CREATE POLICY "Admins can view all variations" ON public.variations
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin())
    OR auth.uid() = (SELECT jobs.contractor_id FROM public.jobs WHERE jobs.id = variations.job_id)
  );

DROP POLICY IF EXISTS "Admins can view all signatures" ON public.signatures;
CREATE POLICY "Admins can view all signatures" ON public.signatures
  FOR SELECT TO authenticated
  USING (
    (SELECT public.is_admin())
    OR auth.uid() = (
      SELECT j.contractor_id
      FROM public.variations v JOIN public.jobs j ON j.id = v.job_id
      WHERE v.id = signatures.variation_id
    )
  );

-- ── New functions are private by default ───────────────────────────────────
-- By default, every function postgres creates can be called by anyone over
-- the API (that is how sign_variation got exposed). From now on a new
-- function is callable only by its owner and service_role until a migration
-- grants it explicitly, e.g.:
--   GRANT EXECUTE ON FUNCTION public.my_fn(uuid) TO authenticated;
-- Existing functions keep their current grants.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
