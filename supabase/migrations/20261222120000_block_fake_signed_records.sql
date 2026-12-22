-- Block fake "signed" records (dispute audit, 2026-12-22).
--
-- 20260725105048_lock_signed_variations.sql stops a contractor UPDATING a
-- variation to 'signed', but the INSERT policy only checked ownership and
-- subscription. Using the public API directly, a contractor could insert a row
-- that was already 'signed', with no signature and any creation date. They
-- could also log a delivery as evidence_source = 'system', which the PDF prints
-- as "sent by the platform".
--
-- Two layers below: the policies limit the VALUES a contractor may write, and
-- column grants limit WHICH columns they may write, so the server-set ones
-- (ids, tokens, timestamps) always come from the database.
--
-- Unaffected: sign_variation() and the cron run as service_role, which bypasses
-- RLS and keeps its own grants.

-- ── Variations ──────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Contractors can insert variations with active subscription" ON public.variations;
CREATE POLICY "Contractors can insert variations with active subscription"
  ON public.variations FOR INSERT
  WITH CHECK (
    auth.uid() = (
      SELECT contractor_id FROM public.jobs WHERE id = job_id
    )
    AND public.has_active_subscription()
    AND status = 'draft'   -- only sign_variation() may produce a signed row
  );

-- Signed-out visitors never write here; signing goes through /api/sign.
REVOKE INSERT, UPDATE, DELETE ON public.variations FROM anon;

-- The columns the new-variation form sends. Adding a field to that form means
-- adding its column here, or the insert fails with "permission denied".
REVOKE INSERT, UPDATE ON public.variations FROM authenticated;
GRANT INSERT (
  job_id, description, cost, date, photo_url, status, signature_token_expires_at
) ON public.variations TO authenticated;

-- Without this, created_at could be backdated by an UPDATE straight after the
-- insert. The existing UPDATE policy still limits this to unsigned rows.
GRANT UPDATE (description, cost, date, photo_url) ON public.variations TO authenticated;

-- ── Delivery log ────────────────────────────────────────────────────────────
DROP POLICY IF EXISTS "Contractors can record own deliveries" ON public.variation_deliveries;
CREATE POLICY "Contractors can record own deliveries"
  ON public.variation_deliveries FOR INSERT
  WITH CHECK (
    recorded_by = auth.uid()
    AND evidence_source = 'declared'   -- 'system' is for sends the platform made
    AND auth.uid() = (
      SELECT j.contractor_id
      FROM public.variations v
      JOIN public.jobs j ON j.id = v.job_id
      WHERE v.id = variation_id
    )
  );

-- Append-only, and sent_at / created_at always come from the database clock.
REVOKE INSERT, UPDATE, DELETE ON public.variation_deliveries FROM anon, authenticated;
GRANT INSERT (
  variation_id, channel, recipient, note, evidence_source, recorded_by, client_ip, user_agent
) ON public.variation_deliveries TO authenticated;
