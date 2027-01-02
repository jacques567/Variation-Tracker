// Runs every migration on a throwaway in-memory Postgres (PGlite) and checks
// that a contractor still can't fake or alter signed records. Never connects to
// the live database.
import { test, before, after } from 'node:test'
import assert from 'node:assert/strict'
import { readdirSync, readFileSync } from 'node:fs'
import { PGlite } from '@electric-sql/pglite'
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto'
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp'

const MIGRATIONS = new URL('../../supabase/migrations/', import.meta.url)
const USER = '11111111-1111-4111-8111-111111111111'
const JOB = '22222222-2222-4222-8222-222222222222'
const VARIATION = '33333333-3333-4333-8333-333333333333'

// The parts of Supabase the migrations expect to exist already.
const SUPABASE_STUBS = `
  CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role BYPASSRLS;
  CREATE SCHEMA auth; CREATE SCHEMA storage; CREATE SCHEMA extensions; CREATE SCHEMA cron;
  CREATE TABLE auth.users (id uuid PRIMARY KEY, email text, raw_user_meta_data jsonb);
  CREATE FUNCTION auth.uid() RETURNS uuid LANGUAGE sql STABLE AS $$ SELECT nullif(current_setting('test.uid', true), '')::uuid $$;
  CREATE FUNCTION auth.email() RETURNS text LANGUAGE sql STABLE AS $$ SELECT NULL::text $$;
  CREATE FUNCTION auth.role() RETURNS text LANGUAGE sql STABLE AS $$ SELECT current_user::text $$;
  CREATE TABLE storage.buckets (id text PRIMARY KEY, name text, public bool, file_size_limit bigint, allowed_mime_types text[]);
  CREATE TABLE storage.objects (id uuid DEFAULT gen_random_uuid(), bucket_id text, name text);
  ALTER TABLE storage.objects ENABLE ROW LEVEL SECURITY;
  CREATE FUNCTION storage.foldername(n text) RETURNS text[] LANGUAGE sql AS $$ SELECT string_to_array(n, '/') $$;
  CREATE PUBLICATION supabase_realtime;
  CREATE TABLE cron.job (jobname text);
  CREATE FUNCTION cron.schedule(text, text, text) RETURNS bigint LANGUAGE sql AS $$ SELECT 1::bigint $$;
  CREATE FUNCTION cron.unschedule(text) RETURNS bool LANGUAGE sql AS $$ SELECT true $$;
  GRANT USAGE ON SCHEMA public, auth, storage, extensions TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated, service_role;
  ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
  GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA auth TO PUBLIC;
`

const db = new PGlite({ extensions: { pgcrypto, uuid_ossp } })

async function as(role, sql) {
  await db.exec(`SET test.uid = '${role === 'authenticated' ? USER : ''}'; SET ROLE ${role}`)
  try {
    return await db.query(sql)
  } finally {
    await db.exec('RESET ROLE')
  }
}

const contractor = (sql) => as('authenticated', sql)
const denied = (sql) => assert.rejects(contractor(sql), /permission denied|row-level security/)
const insertVariation = (status) =>
  `INSERT INTO variations (job_id, description, cost, date, status, signature_token_expires_at)
   VALUES ('${JOB}', 'Beam', 400000, '2026-12-01', '${status}', now() + interval '7 days')`
const insertDelivery = (source) =>
  `INSERT INTO variation_deliveries (variation_id, channel, evidence_source, recorded_by)
   VALUES ('${VARIATION}', 'email', '${source}', '${USER}')`

before(async () => {
  await db.exec(SUPABASE_STUBS)
  for (const file of readdirSync(MIGRATIONS).filter((f) => f.endsWith('.sql')).sort()) {
    // pg_cron can't be installed in PGlite; the cron schema is stubbed above.
    const sql = readFileSync(new URL(file, MIGRATIONS), 'utf8').replace(/create extension[^;]*pg_cron[^;]*;/gi, '')
    try {
      await db.exec(sql)
    } catch (err) {
      throw new Error(`Migration ${file} failed: ${err.message}`)
    }
  }
  await db.exec(`
    INSERT INTO auth.users VALUES ('${USER}', 'builder@example.test', '{"full_name":"Test Builder"}');
    UPDATE contractors SET subscription_status = 'active' WHERE id = '${USER}';
    INSERT INTO jobs (id, contractor_id, client_name, client_email, job_name, address, original_value)
      VALUES ('${JOB}', '${USER}', 'Pat', 'pat@example.test', 'Job', 'Address', 100);
  `)
})

after(() => db.close())

test('a contractor can create a draft and log their own delivery', async () => {
  await contractor(insertVariation('draft'))
  await db.exec(`UPDATE variations SET id = '${VARIATION}'`)
  await contractor(insertDelivery('declared'))
})

test('a contractor cannot insert a variation that is not a draft', async () => {
  await denied(insertVariation('signed'))
  await denied(insertVariation('pending'))
})

test('a contractor cannot backdate a variation', () =>
  denied(`INSERT INTO variations (job_id, description, cost, status, created_at) VALUES ('${JOB}', 'x', 1, 'draft', '2020-01-01')`))

test('a contractor cannot log a delivery as sent by the platform', () => denied(insertDelivery('system')))

test('a contractor cannot change a variation after creating it', async () => {
  for (const change of [
    "description = 'Work B'", 'cost = 1', "date = '2020-01-01'", "photo_url = 'x'",
    "status = 'signed'", "created_at = '2020-01-01'", 'signature_token = gen_random_uuid()',
  ]) {
    await denied(`UPDATE variations SET ${change} WHERE id = '${VARIATION}'`)
  }
})

test('job details can be corrected before anything is signed', () =>
  contractor(`UPDATE jobs SET original_value = 200, client_name = 'Pat Smith' WHERE id = '${JOB}'`))

test('signing still works, and a signed variation cannot be deleted', async () => {
  await as('service_role', `SELECT sign_variation('${VARIATION}', 'Pat', 'data:image/png;base64,x', null, 'cost of £4,000.00', 'UA')`)
  await contractor(`DELETE FROM variations WHERE id = '${VARIATION}'`)
  const { rows } = await db.query(
    `SELECT v.status, s.client_name FROM variations v JOIN signatures s ON s.variation_id = v.id WHERE v.id = '${VARIATION}'`
  )
  assert.deepEqual(rows, [{ status: 'signed', client_name: 'Pat' }])
})

test('job details are locked once a variation is signed', async () => {
  for (const change of [
    'original_value = 1', "job_name = 'x'", "client_name = 'x'", "address = 'x'", "created_at = '2020-01-01'",
  ]) {
    for (const role of ['authenticated', 'service_role']) {
      await assert.rejects(as(role, `UPDATE jobs SET ${change} WHERE id = '${JOB}'`), /after a variation is signed/)
    }
  }
  const { affectedRows } = await contractor(
    `UPDATE jobs SET client_email = 'new@example.test', client_phone = '1', category = 'x', status = 'archived' WHERE id = '${JOB}'`
  )
  assert.equal(affectedRows, 1)
})

test('an unsigned variation can still be cancelled', async () => {
  await contractor(insertVariation('draft'))
  const { affectedRows } = await contractor(`DELETE FROM variations WHERE status = 'draft'`)
  assert.equal(affectedRows, 1)
})
