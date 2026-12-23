import { test, expect } from '@playwright/test'
import { canSeedUsers, createTestUser, noSeedReason, openEmailLink } from './helpers/test-user'

/**
 * Regression test for the "Contractor not found" misdiagnosis bug.
 *
 * jobs/new/page.tsx used to discard the Supabase error when fetching the
 * contractor's subscription row, so a genuine query failure looked
 * identical to "no contractor row found" — the same message shown for
 * orphaned accounts missing a contractors row entirely. This test forces
 * the contractor lookup to fail and asserts the distinct error message
 * is shown instead of the misleading "Contractor not found" text.
 */

test.describe('Job creation — contractor lookup failure', () => {
  test.skip(!canSeedUsers, noSeedReason)

  const password = 'TestPassword123!'

  test('shows a distinct error when the contractor lookup fails', async ({ page }, testInfo) => {
    // Unique per (worker, browser project) — Date.now() alone can collide when
    // chromium/firefox workers start within the same millisecond, which caused
    // a real "User already registered" 422 in CI.
    const email = `test-contractor-error-${testInfo.workerIndex}-${testInfo.project.name}-${Date.now()}@example.com`

    await createTestUser(email, password)
    // Signs this page's cookies in and starts the trial.
    await openEmailLink(page.context().request, 'magiclink', email)

    // Force the contractor subscription lookup to fail once we're past
    // login, so we exercise the new error branch rather than the happy path.
    await page.route('**/rest/v1/contractors*', route => {
      if (route.request().method() === 'GET') {
        return route.fulfill({
          status: 500,
          contentType: 'application/json',
          body: JSON.stringify({ message: 'simulated contractor lookup failure' }),
        })
      }
      return route.continue()
    })

    await page.goto('/jobs/new')
    await page.waitForLoadState('networkidle')

    await page.locator('input[name="job_name"]').fill('Test Job')
    await page.getByText('or enter address manually').click()
    await page.getByPlaceholder('14 Maple Street, Manchester, M1 1AB').fill('14 Maple Street, Manchester, M1 1AB')
    await page.locator('input[name="original_value"]').fill('5000')
    await page.locator('input[name="client_name"]').fill('Test Client')
    await page.locator('input[name="client_email"]').fill('client@example.com')
    await page.locator('input[name="client_email_confirm"]').fill('client@example.com')

    await page.locator('button[type="submit"]').click()

    // Generous timeout: CI runners are slower than local dev, and this is
    // waiting on a real round trip to production Supabase before the UI updates.
    // Scope to <p> to avoid the Next.js dev-overlay <span> that reproduces the
    // source-code line containing the same text ("setError('Unable to verify...)")
    // which would cause a strict-mode violation with page.getByText().
    const errorBanner = page.locator('p').filter({ hasText: 'Unable to verify your account right now' })
    await expect(errorBanner).toBeVisible({ timeout: 20000 })
    await expect(page.locator('p').filter({ hasText: 'Contractor not found' })).not.toBeVisible()
  })
})
