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
  for (let page = 1; page <= MAX_PAGES; page++) {
    const { data, error } = await supabase.auth.admin.listUsers({ page, perPage: PAGE_SIZE });
    if (error) {
      console.warn('[global-teardown] Failed to list users:', error.message);
      return;
    }
    for (const user of data.users) {
      if (user.email?.toLowerCase().endsWith(TEST_EMAIL_SUFFIX)) ids.push(user.id);
    }
    if (data.users.length < PAGE_SIZE) break;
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
