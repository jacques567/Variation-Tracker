import { test, expect, type APIRequestContext } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

/**
 * Google signups never go through /api/auth/signup, so their free trial is
 * started in /api/auth/callback. Without that they land on the paywall.
 *
 * Real Google sign-in can't be automated, so this uses an emailed-link token,
 * which goes through the same callback and the same startTrialIfNew() call. The
 * account starts out exactly like a Google one: a profile with no subscription
 * status, created by the handle_new_user trigger.
 */

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

test.describe('Free trial for signups that skip /api/auth/signup', () => {
  test.skip(!url || !serviceRoleKey, 'Missing Supabase service role credentials.');

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  let supabase: any;
  let userId: string | null = null;
  let email: string;

  test.beforeEach(async () => {
    supabase = createClient(url!, serviceRoleKey!, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    email = `oauth-trial-qa-${crypto.randomUUID()}@example.com`;
    const { data, error } = await supabase.auth.admin.createUser({ email, email_confirm: true });
    if (error) throw new Error(`Failed to seed user: ${error.message}`);
    userId = data.user.id;
  });

  test.afterEach(async () => {
    if (userId) await supabase.auth.admin.deleteUser(userId);
    userId = null;
  });

  async function signInThroughCallback(request: APIRequestContext) {
    const { data, error } = await supabase.auth.admin.generateLink({ type: 'magiclink', email });
    if (error) throw new Error(`Failed to create sign-in token: ${error.message}`);
    const response = await request.get('/api/auth/callback', {
      params: { type: 'magiclink', token_hash: data.properties.hashed_token },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(307);
    expect(new URL(response.headers()['location']).pathname).toBe('/jobs');
  }

  async function readSubscription() {
    const { data, error } = await supabase
      .from('contractors')
      .select('subscription_status, trial_ends_at')
      .eq('id', userId)
      .single();
    if (error) throw new Error(error.message);
    return data;
  }

  test('first sign-in starts a trial', async ({ request }) => {
    expect(await readSubscription()).toEqual({ subscription_status: null, trial_ends_at: null });

    await signInThroughCallback(request);

    const after = await readSubscription();
    expect(after.subscription_status).toBe('trialing');
    expect(new Date(after.trial_ends_at).getTime()).toBeGreaterThan(Date.now());
  });

  test('signing in again does not restart an ended trial', async ({ request }) => {
    // What expire_trials() leaves behind.
    const ended = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const { error } = await supabase
      .from('contractors')
      .update({ subscription_status: 'none', trial_ends_at: ended })
      .eq('id', userId);
    if (error) throw new Error(error.message);

    await signInThroughCallback(request);

    const after = await readSubscription();
    expect(after.subscription_status).toBe('none');
    expect(new Date(after.trial_ends_at).toISOString()).toBe(ended);
  });

  test('a signed-in user is never redirected off the site by ?next=', async ({ request }) => {
    await signInThroughCallback(request);

    const response = await request.get('/login', {
      params: { next: '/\\evil.com' },
      maxRedirects: 0,
    });
    expect(response.status()).toBe(307);
    const location = new URL(response.headers()['location'], 'http://localhost:3000');
    expect(location.hostname).toBe('localhost');
    expect(location.pathname).toBe('/jobs');
  });
});
