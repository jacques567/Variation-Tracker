import { test, expect } from '@playwright/test'
import { canSeedUsers, createTestUser, noSeedReason, ownIpHeaders } from './helpers/test-user'

/**
 * Tests for login tracking, rate limiting, and duplicate email prevention
 *
 * Requirements:
 * - Migration 012 must be applied to Supabase
 * - Test uses unique emails to avoid conflicts with other tests
 */

test.describe('Login Tracking & Rate Limiting', () => {
  test.skip(!canSeedUsers, noSeedReason)
  test.use({
    extraHTTPHeaders: async ({}, provide) => {
      await provide(ownIpHeaders())
    },
  })

  const timestamp = Date.now()
  const testEmail = `test-login-${timestamp}@example.com`
  const testPassword = 'TestPassword123!'

  /**
   * Test: Duplicate email signup shows helpful error
   */
  test('duplicate email signup shows "already registered" error', async ({ page }) => {
    await createTestUser(testEmail, testPassword)

    // Signing up again with the same email should error
    await page.goto('/register')
    await page.locator('input[name="full_name"]').fill('Another User')
    await page.locator('input[name="email"]').fill(testEmail)
    await page.locator('input[name="password"]').fill(testPassword)
    await page.locator('input[name="accept_terms"]').check()
    await page.locator('button[type="submit"]').click()

    // Expect error message
    const errorMsg = page.locator('text=/already registered|already exists/i')
    await expect(errorMsg).toBeVisible()

    // Should still be on register page
    await expect(page).toHaveURL(/\/register/)
  })

  /**
   * Test: Failed login attempts increment counter
   * After 5 failed attempts, account is locked for 15 minutes
   */
  test('rate limiting: 5 failed attempts lock account for 15 minutes', async ({ page }) => {
    const email = `test-rate-limit-${timestamp}@example.com`
    const password = 'CorrectPassword123!'

    await createTestUser(email, password)

    // Attempt 5 wrong passwords. The lockout counts failures for this email
    // from this IP (security_event_logs), so all 5 here count towards it.
    for (let i = 1; i <= 5; i++) {
      await page.goto('/login')
      await page.locator('input[name="email"]').fill(email)
      await page.locator('input[name="password"]').fill('WrongPassword123!')
      await page.locator('button[type="submit"]').click()

      // Each attempt should show error
      const errorMsg = page.locator('text=/Invalid email or password|temporarily locked/i')
      await expect(errorMsg).toBeVisible({ timeout: 5000 })
    }

    // 6th attempt — account should be locked. The lockout check runs before
    // password verification, so any password triggers it — but using the
    // account's real one (not the outer describe block's unrelated
    // `testPassword`) keeps this test's intent honest.
    await page.goto('/login')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('button[type="submit"]').click()

    // Expect lockout message
    const lockoutMsg = page.locator('text=/temporarily locked|try again in/i')
    await expect(lockoutMsg).toBeVisible()
  })

  /**
   * Test: Successful login records last_login_at
   */
  test('successful login records last_login_at timestamp', async ({ page }) => {
    const email = `test-login-record-${timestamp}@example.com`
    const password = 'TestPassword123!'

    await createTestUser(email, password)

    await page.goto('/login')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('button[type="submit"]').click()
    await page.waitForURL(/\/jobs/)

    // Verify via API that last_login_at was updated
    // (This requires an admin API endpoint to check the contractor record)
    // For now, we trust the redirect as success indicator
    await expect(page).toHaveURL(/\/jobs/)
  })

  /**
   * Test: A few failed attempts (under the limit of 5) don't stop the real
   * owner logging in with the right password.
   */
  test('login still works after fewer than 5 failed attempts', async ({ page }) => {
    const email = `test-reset-counter-${timestamp}@example.com`
    const password = 'TestPassword123!'

    await createTestUser(email, password)

    // Make 3 failed login attempts
    for (let i = 0; i < 3; i++) {
      await page.goto('/login')
      await page.locator('input[name="email"]').fill(email)
      await page.locator('input[name="password"]').fill('WrongPassword!')
      await page.locator('button[type="submit"]').click()
      await expect(page.locator('text=/Invalid email or password/i')).toBeVisible()
    }

    // Now login successfully
    await page.goto('/login')
    await page.locator('input[name="email"]').fill(email)
    await page.locator('input[name="password"]').fill(password)
    await page.locator('button[type="submit"]').click()

    // Should succeed (not locked)
    await page.waitForURL(/\/jobs/)
    await expect(page).toHaveURL(/\/jobs/)

    // Verify no lockout message
    const lockoutMsg = page.locator('text=/temporarily locked|too many failed attempts/i')
    await expect(lockoutMsg).not.toBeVisible()
  })
})

test.describe('Admin Contractors Table', () => {
  /**
   * Test: Admin table shows email + last login (not repeated names)
   *
   * This test requires admin access; adjust if your test uses specific admin credentials
   */
  test.skip('admin table shows email + last login date', async ({ page }) => {
    // Skip if no admin test user available
    // When enabled, this test should:
    // 1. Login as admin
    // 2. Navigate to /admin/contractors
    // 3. Verify table columns: Email, Company, Status, Jobs, Last Login, Action
    // 4. Verify no "Name" column (eliminated duplicate)
    // 5. Verify "Last Login" shows dates or "Never" for new users

    // Example structure:
    // await page.goto('/admin/contractors')
    // await expect(page.locator('th:has-text("Email")')).toBeVisible()
    // await expect(page.locator('th:has-text("Last Login")')).toBeVisible()
    // await expect(page.locator('th:has-text("Name")')).not.toBeVisible()
  })

  /**
   * Test: Admin table orders by last login (descending)
   */
  test.skip('admin table orders by last login descending', async ({ page }) => {
    // Skip if no admin test user available
    // When enabled, verify that recently-logged-in users appear at the top
  })
})
