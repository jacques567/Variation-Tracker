-- Lock a job's details once anything on it is signed (dispute audit, fix 2).
--
-- The statement of account prints the contract value, job name, client name and
-- address next to the client's signature. Until now a contractor could change
-- any of them through the public API after the client had signed, and the
-- statement would show the new figures beside the old signature. created_at is
-- included because the statement prints it as the date the job was added.
--
-- No app screen edits these fields. Client email and phone, category and status
-- stay editable, because contact details change and jobs get archived.
--
-- A trigger, not a policy, so it also covers service_role and the SQL editor.
-- To correct a genuine mistake, disable the trigger deliberately.

CREATE OR REPLACE FUNCTION public.lock_signed_job_details()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- sign_variation() locks the variation row. Taking the same lock makes this
  -- wait for a signature in progress, so the check below can't miss it.
  PERFORM 1 FROM public.variations WHERE job_id = OLD.id FOR UPDATE;

  IF EXISTS (
    SELECT 1 FROM public.variations
    WHERE job_id = OLD.id AND status = 'signed'
  ) THEN
    RAISE EXCEPTION
      'Cannot change the contract value, job name, client name or address after a variation is signed. (job_id: %)', OLD.id
      USING ERRCODE = '23514'; -- check_violation
  END IF;
  RETURN NEW;
END;
$$;

-- Trigger functions are not callable directly, so no EXECUTE grant is needed.
REVOKE EXECUTE ON FUNCTION public.lock_signed_job_details() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS trg_lock_signed_job_details ON public.jobs;

CREATE TRIGGER trg_lock_signed_job_details
  BEFORE UPDATE ON public.jobs
  FOR EACH ROW
  WHEN (
    (OLD.original_value, OLD.job_name, OLD.client_name, OLD.address, OLD.created_at)
    IS DISTINCT FROM
    (NEW.original_value, NEW.job_name, NEW.client_name, NEW.address, NEW.created_at)
  )
  EXECUTE FUNCTION public.lock_signed_job_details();
