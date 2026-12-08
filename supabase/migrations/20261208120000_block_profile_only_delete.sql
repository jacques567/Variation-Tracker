-- ─── BLOCK DELETING A PROFILE WHILE ITS LOGIN STILL EXISTS ──────────────────
--
-- Incident 2026-12-01: beta1@test.com could sign in but had no row in
-- public.contractors (a manual cleanup on 2026-07-25 deleted the profile and
-- left the login). Every write that references the profile then failed with
-- a raw foreign-key error ("job_categories_contractor_id_fkey").
--
-- A new login and its profile are created together (handle_new_user trigger),
-- and no app path deletes a profile on its own. The remaining risk is a
-- manual DELETE / script / cleanup that removes only the profile.
--
-- This trigger rejects that. Deleting the login (auth.users) still works:
-- the cascade removes the login row first, so by the time this trigger runs
-- the login no longer exists and the delete is allowed.

CREATE OR REPLACE FUNCTION public.prevent_orphaning_login()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF EXISTS (SELECT 1 FROM auth.users WHERE id = OLD.id) THEN
    RAISE EXCEPTION
      'Cannot delete a contractor profile while its login still exists — delete the login (auth user) instead; the profile is removed with it. (contractor_id: %)', OLD.id
      USING ERRCODE = '23503'; -- foreign_key_violation: closest standard code
  END IF;
  RETURN OLD;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_orphaning_login ON public.contractors;

CREATE TRIGGER trg_prevent_orphaning_login
  BEFORE DELETE ON public.contractors
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_orphaning_login();

COMMENT ON FUNCTION public.prevent_orphaning_login IS
  'Blocks deleting a contractors row while its auth.users login exists, so an account can never be left able to sign in with no profile. Delete the auth user instead.';
