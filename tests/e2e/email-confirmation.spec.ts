import { test, expect } from '@playwright/test';
import { createConfirmationToken } from '../../src/lib/email-confirmation';
import { adminClient, canSeedUsers, createTestUser, noSeedReason, openEmailLink, ownIpHeaders } from './helpers/test-user';

/**
 * New accounts must confirm their email before they can sign in, so nobody can
 * open an account with someone else's address.
 *
 * Addresses here are @resend.dev: Resend accepts and discards those, so a local
 * run with a real API key never sends to a stranger. global-teardown only cleans
 * @example.com, so each test deletes its own account.
 */
const password = 'TestPassword123!';

test.describe('Email confirmation', () => {
  test.skip(!canSeedUsers, noSeedReason);
  test.use({
    extraHTTPHeaders: async ({}, provide) => {
      await provide(ownIpHeaders());
    },
  });

  let email: string;
  let userId: string | null = null;

  test.beforeEach(() => {
    email = `delivered+${crypto.randomUUID()}@resend.dev`;
  });

  test.afterEach(async () => {
    if (userId) await adminClient().auth.admin.deleteUser(userId);
    userId = null;
  });

  async function subscriptionStatus() {
    const { data } = await adminClient().from('contractors').select('subscription_status').eq('id', userId).single();
    return data.subscription_status;
  }

  test('an unconfirmed account cannot sign in, even with the right password', async ({ request }) => {
    userId = await createTestUser(email, password, { confirmed: false });

    const response = await request.post('/api/auth/login', { data: { email, password } });
    expect(response.status()).toBe(403);
    expect((await response.json()).errorCode).toBe('email_not_confirmed');

    const jobs = await request.get('/jobs', { maxRedirects: 0 });
    expect(new URL(jobs.headers()['location'], 'http://localhost:3000').pathname).toBe('/login');
  });

  test('a wrong password never reveals that the account is unconfirmed', async ({ request }) => {
    userId = await createTestUser(email, password, { confirmed: false });

    const response = await request.post('/api/auth/login', { data: { email, password: 'WrongPassword1!' } });
    expect(response.status()).toBe(401);
    expect((await response.json()).error).toBe('Invalid email or password');
  });

  test('the emailed link confirms the account, starts the trial and signs in', async ({ request }) => {
    userId = await createTestUser(email, password, { confirmed: false });
    expect(await subscriptionStatus()).toBeNull();

    expect(await openEmailLink(request, 'signup', email, password)).toBe('/jobs');

    expect(await subscriptionStatus()).toBe('trialing');
    expect((await request.get('/jobs', { maxRedirects: 0 })).status()).toBe(200);
  });

  // Uses the exact token we email. Making a separate link here would hide a dead one.
  for (const [name, seedFirst] of [['a new account', false], ['an existing unconfirmed account', true]] as const) {
    test(`the link emailed at signup works for ${name}`, async ({ request }) => {
      if (seedFirst) userId = await createTestUser(email, 'StrangersPassword1!', { confirmed: false });

      const token = await createConfirmationToken({ email, password, fullName: 'Real Owner' });
      const { data } = await adminClient().from('contractors').select('id, full_name').eq('email', email).single();
      userId = data.id;
      expect(data.full_name).toBe('Real Owner');

      const response = await request.get('/api/auth/callback', {
        params: { type: 'signup', token_hash: token! },
        maxRedirects: 0,
      });
      expect(new URL(response.headers()['location']).pathname).toBe('/jobs');
      expect(await subscriptionStatus()).toBe('trialing');
      expect((await request.post('/api/auth/login', { data: { email, password } })).status()).toBe(200);
    });
  }

  test('a password reset as the first sign-in still starts the trial', async ({ request }) => {
    userId = await createTestUser(email, password, { confirmed: false });

    expect(await openEmailLink(request, 'recovery', email)).toBe('/reset-password');

    expect(await subscriptionStatus()).toBe('trialing');
  });

  test('signing up over an unconfirmed account replaces its password', async ({ request, playwright }) => {
    // Needs a real send: the route reports failure (and stops) without a key.
    test.skip(!process.env.TEST_EMAIL_SENDING, 'Set TEST_EMAIL_SENDING=1 when the server has a RESEND_API_KEY.');
    const strangersPassword = 'StrangersPassword1!';
    userId = await createTestUser(email, strangersPassword, { confirmed: false });

    const signup = await request.post('/api/auth/signup', {
      data: { email, password, full_name: 'Real Owner' },
    });
    expect(signup.status(), await signup.text()).toBe(200);
    expect(await signup.json()).toEqual({ success: true });

    await openEmailLink(request, 'signup', email, password);

    const fresh = await playwright.request.newContext({
      baseURL: 'http://localhost:3000',
      extraHTTPHeaders: ownIpHeaders(),
    });
    expect((await fresh.post('/api/auth/login', { data: { email, password: strangersPassword } })).status()).toBe(401);
    expect((await fresh.post('/api/auth/login', { data: { email, password } })).status()).toBe(200);
    await fresh.dispose();

    const { data } = await adminClient().from('contractors').select('full_name').eq('id', userId).single();
    expect(data.full_name).toBe('Real Owner');
  });
});

test('the register form tells people to check their email', async ({ page }) => {
  await page.route('**/api/auth/signup', (route) => route.fulfill({ json: { success: true } }));
  await page.goto('/register');
  await page.locator('input[name="full_name"]').fill('Test User');
  await page.locator('input[name="email"]').fill('someone@example.com');
  await page.locator('input[name="password"]').fill(password);
  await page.locator('input[name="accept_terms"]').check();
  await page.locator('button[type="submit"]').click();

  await expect(page.getByRole('heading', { name: 'Check your email' })).toBeVisible();
  await expect(page.getByText('someone@example.com')).toBeVisible();

  await page.getByRole('button', { name: 'Sign up again' }).click();
  await expect(page.getByRole('heading', { name: 'Create your account' })).toBeVisible();
});
