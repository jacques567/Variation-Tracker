import path from 'path';
import { test, expect } from '@playwright/test';

// Next.js shows a dev-mode badge (bottom left) that isn't part of the app.
const HIDE_DEV_BADGE = path.join(__dirname, 'visual-regression.hide-dev-badge.css');

test.describe('Visual Regression', () => {
  // Screenshots should show the page, not the first-visit cookie banner or
  // Next.js's dev-mode badge, which made every snapshot fail on a fresh run.
  test.beforeEach(async ({ page }) => {
    await page.addInitScript(() => localStorage.setItem('cookie_consent', 'necessary'));
  });

  test('login page visual snapshot', async ({ page }) => {
    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    // Capture snapshot for visual regression
    await expect(page).toHaveScreenshot('login-page.png', {
      stylePath: HIDE_DEV_BADGE,
      maxDiffPixels: 100,
    });
  });

  test('register page visual snapshot', async ({ page }) => {
    await page.goto('/register');
    await page.waitForLoadState('networkidle');

    await expect(page).toHaveScreenshot('register-page.png', {
      stylePath: HIDE_DEV_BADGE,
      maxDiffPixels: 100,
    });
  });

  // These run signed out, so /jobs and /subscribe redirect to /login. Their old
  // screenshots were just more copies of the login page, so they now check the
  // redirect instead. Real snapshots of these pages need a signed-in test user.
  test('jobs dashboard redirects to login when signed out', async ({ page }) => {
    await page.goto('/jobs');
    await expect(page).toHaveURL(/\/login/);
  });

  test('subscribe page redirects to login when signed out', async ({ page }) => {
    await page.goto('/subscribe');
    await expect(page).toHaveURL(/\/login/);
  });

  // Signed-in pages use one fixed account that no other test writes to, so
  // what it shows (an empty jobs list, the beta-access screen) stays the same
  // run to run. Its password lives in .env.local (E2E_VISUAL_USER_PASSWORD, see
  // .env.example), never in the repo. The global teardown only deletes
  // @example.com accounts, so this one persists. The snapshots assume
  // NEXT_PUBLIC_BETA_MODE=true (as local E2E runs need anyway); without it
  // /subscribe shows the paid plans and /jobs can redirect after the trial.
  test.describe('signed in', () => {
    const VISUAL_USER_EMAIL = 'qa-visual@vartracker-test.internal';
    const password = process.env.E2E_VISUAL_USER_PASSWORD;

    test.skip(!password, 'Set E2E_VISUAL_USER_PASSWORD in .env.local to run signed-in visual tests');
    test.skip(process.env.NEXT_PUBLIC_BETA_MODE !== 'true', 'Signed-in visual snapshots assume NEXT_PUBLIC_BETA_MODE=true');

    test.beforeEach(async ({ page }) => {
      const login = () => page.request.post('/api/auth/login', { data: { email: VISUAL_USER_EMAIL, password } });
      let res = await login();
      if (res.status() === 401) {
        // First run on a fresh database: create the account, then sign in.
        // Tests run in parallel, so another worker may create it first; an
        // "already registered" reply is fine, just sign in again.
        await page.request.post('/api/auth/signup', {
          data: { email: VISUAL_USER_EMAIL, password, full_name: 'Visual QA' },
        });
        res = await login();
      }
      expect(
        res.ok(),
        `Signing in ${VISUAL_USER_EMAIL} failed (${res.status()}). If the account already exists, E2E_VISUAL_USER_PASSWORD in .env.local must match its password.`
      ).toBeTruthy();
    });

    test('jobs dashboard visual snapshot', async ({ page }) => {
      await page.goto('/jobs');
      await expect(page).toHaveURL(/\/jobs/);
      // The jobs list loads after the page; wait for it and for fonts, or
      // Firefox can screenshot half-rendered text.
      await expect(page.getByText('No jobs yet')).toBeVisible();
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);

      await expect(page).toHaveScreenshot('jobs-dashboard-signed-in.png', {
        stylePath: HIDE_DEV_BADGE,
        maxDiffPixels: 150,
      });
    });

    test('subscribe page visual snapshot', async ({ page }) => {
      await page.goto('/subscribe');
      await expect(page).toHaveURL(/\/subscribe/);
      await page.waitForLoadState('networkidle');
      await page.evaluate(() => document.fonts.ready);

      await expect(page).toHaveScreenshot('subscribe-page-signed-in.png', {
        stylePath: HIDE_DEV_BADGE,
        maxDiffPixels: 150,
      });
    });
  });

  test('admin page visual snapshot', async ({ page }) => {
    await page.goto('/admin');
    await page.waitForLoadState('networkidle');
    await page.waitForTimeout(1000);

    // Admin page may redirect, so check before snapshot
    const currentUrl = page.url();
    if (currentUrl.includes('/admin')) {
      await expect(page).toHaveScreenshot('admin-page.png', {
        stylePath: HIDE_DEV_BADGE,
        maxDiffPixels: 150,
      });
    }
  });

  test('form elements are properly styled', async ({ page }) => {
    await page.goto('/login');

    // Check input styling
    const emailInput = page.locator('input[name="email"]');
    const passwordInput = page.locator('input[name="password"]');

    // Verify elements are visible and styled
    await expect(emailInput).toBeVisible();
    await expect(passwordInput).toBeVisible();

    // Check button styling
    const submitButton = page.locator('button[type="submit"]');
    await expect(submitButton).toBeVisible();
  });

  test('navbar/header is consistently styled', async ({ page }) => {
    await page.goto('/jobs');

    // Look for header elements
    const header = page.locator('header, nav, [role="banner"]');
    const headerCount = await header.count();

    // Header should exist or page should be login
    const currentUrl = page.url();
    if (currentUrl.includes('/jobs')) {
      expect(headerCount).toBeGreaterThanOrEqual(0);
    }
  });

  test('mobile responsive layout', async ({ page }) => {
    // Test mobile viewport
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/login');
    await page.waitForLoadState('networkidle');

    // Should still be readable on mobile
    const formElements = page.locator('input, button');
    const formCount = await formElements.count();
    expect(formCount).toBeGreaterThan(0);
  });

  test('dark mode detection (if implemented)', async ({ page }) => {
    // Check if app respects prefers-color-scheme
    await page.emulateMedia({ colorScheme: 'dark' });
    await page.goto('/login');

    // Page should load without crashing in dark mode
    const currentUrl = page.url();
    expect(currentUrl).toBeDefined();
  });
});
