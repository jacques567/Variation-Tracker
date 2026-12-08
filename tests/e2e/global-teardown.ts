import { createClient } from '@supabase/supabase-js';

/**
 * Deletes the logins created by this E2E run so QA accounts don't pile up.
 * Tests create accounts with emails ending in @example.com (see
 * login-tracking-rate-limit.spec.ts, auth-flow.spec.ts) — anything else is
 * real user data and must never be touched here.
 *
 * We delete the LOGIN (auth user), not the contractors row. The contractors
 * row is removed automatically with it, and the database refuses to delete a
 * profile while its login exists (migration 20261208120000) so an account can
 * never be left able to sign in with no profile.
 */
const TEST_EMAIL_SUFFIX = '@example.com';
const PAGE_SIZE = 1000;
const MAX_PAGES = 20; // safety cap: 20,000 users
// A normal run creates a handful of accounts. If far more match, something is
// off (or a big backlog exists), so stop and let a human clear it deliberately.
const MAX_DELETES_PER_RUN = 100;
// Only delete accounts older than this. Several runs (CI jobs, local runs)
// share one database, so a run finishing must not delete accounts another run
// created minutes ago and is still using. Newer accounts are cleaned by a
// later run.
const MIN_AGE_MS = 60 * 60 * 1000;

export default async function globalTeardown() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !serviceRoleKey) {
    console.warn('[global-teardown] Missing Supabase service role credentials — skipping test account cleanup.');
    return;
  }

  const supabase = createClient(url, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  // Collect ids first, then delete, so deleting doesn't shift the pages.
  const ids: string[] = [];
  let reachedEnd = false;
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) {
      console.warn('[global-teardown] Failed to list users:', error.message);
      return;
    }
    for (const user of data.users) {
      const isTestUser = user.email?.toLowerCase().endsWith(TEST_EMAIL_SUFFIX);
      const isOldEnough = Date.now() - new Date(user.created_at).getTime() > MIN_AGE_MS;
      if (isTestUser && isOldEnough) ids.push(user.id);
    }
    // Stop on an empty page, not a short one: the API may return fewer users
    // per page than requested.
    if (data.users.length === 0) {
      reachedEnd = true;
      break;
    }
  }

  if (!reachedEnd) {
    console.warn(`[global-teardown] Stopped listing after ${MAX_PAGES} pages; some test users may be left.`);
  }

  if (ids.length > MAX_DELETES_PER_RUN) {
    console.warn(
      `[global-teardown] Found ${ids.length} test users (limit ${MAX_DELETES_PER_RUN}) — skipping cleanup. Review and clear the backlog manually.`
    );
    return;
  }

  let deleted = 0;
  let failed = 0;
  for (const id of ids) {
    const { error } = await supabase.auth.admin.deleteUser(id);
    if (error) {
      failed++;
      console.warn(`[global-teardown] Failed to delete test user ${id}:`, error.message);
    } else {
      deleted++;
    }
  }

  console.log(`[global-teardown] Deleted ${deleted} test user(s)${failed ? `, ${failed} failed` : ''}.`);
}
