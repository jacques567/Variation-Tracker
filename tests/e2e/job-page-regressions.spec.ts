import { test, expect, type Page } from '@playwright/test';
import { adminClient, canSeedUsers, createTestUser, noSeedReason, openEmailLink } from './helpers/test-user';

/**
 * Bugs that shipped because nothing exercised these screens signed in with data.
 * Each test seeds its own contractor and deletes it afterwards. Never submit a
 * real signature here: signed jobs can't be deleted, so the rows would stay.
 */
const PIXEL = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==',
  'base64'
);
const PHOTO_URL = `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/variation-photos/e2e/pixel.png`;

test.describe('Job pages with data', () => {
  test.skip(!canSeedUsers, noSeedReason);

  let userId: string;
  let jobId: string;
  let signToken: string;

  test.beforeEach(async ({ page }) => {
    const email = `job-pages-${crypto.randomUUID()}@example.com`;
    userId = await createTestUser(email, 'TestPassword123!');
    await openEmailLink(page.context().request, 'magiclink', email);

    const db = adminClient();
    const must = async (query: PromiseLike<{ data: unknown; error: { message: string } | null }>) => {
      const { data, error } = await query;
      if (error) throw new Error(`Failed to seed: ${error.message}`);
      return data as { id: string; signature_token: string };
    };
    const job = (name: string, category: string) =>
      must(
        db
          .from('jobs')
          .insert({
            contractor_id: userId,
            job_name: name,
            category,
            client_name: 'Test Client',
            client_email: 'client@example.com',
            address: '1 Test Street',
            original_value: 100000,
          })
          .select('id')
          .single()
      );

    await must(
      db.from('job_categories').insert([
        { contractor_id: userId, name: 'Alpha' },
        { contractor_id: userId, name: 'Bravo' },
      ])
    );
    jobId = (await job('Alpha job', 'Alpha')).id;
    await job('Bravo job', 'Bravo');
    signToken = (
      await must(
        db
          .from('variations')
          .insert({ job_id: jobId, description: 'Extra work', cost: 25000, status: 'draft', photo_url: PHOTO_URL })
          .select('id, signature_token')
          .single()
      )
    ).signature_token;
  });

  test.afterEach(async () => {
    if (userId) await adminClient().auth.admin.deleteUser(userId);
  });

  test('deleting a category that has jobs deletes that one, not the first', async ({ page }) => {
    await page.goto('/categories');
    await page.getByTitle('Delete category').nth(1).click();
    await expect(page.getByText('“Bravo” has 1 job.')).toBeVisible();
    await page.getByRole('button', { name: 'Delete Anyway' }).click();

    await expect(page.getByTitle('Delete category')).toHaveCount(1);
    const { data } = await adminClient().from('job_categories').select('name').eq('contractor_id', userId);
    expect(data).toEqual([{ name: 'Alpha' }]);
  });

  test('every copy of the signing link is recorded, not just the first', async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(navigator, 'share', { value: undefined });
      Object.defineProperty(navigator, 'clipboard', { value: { writeText: async () => {} } });
    });
    await page.goto(`/jobs/${jobId}`);

    for (let i = 0; i < 2; i++) {
      const delivery = page.waitForResponse((r) => r.url().includes('/deliveries'));
      await page.getByRole('button', { name: 'Copy sign link' }).click();
      expect((await delivery).ok()).toBe(true);
    }
  });

  test('the job page shows unsigned value and loads variation photos', async ({ page }) => {
    await page.route(PHOTO_URL, (route) => route.fulfill({ contentType: 'image/png', body: PIXEL }));
    await page.goto(`/jobs/${jobId}`);

    await expect(page.getByText('£250.00 in variations awaiting client sign-off')).toBeVisible();
    const photo = page.getByAltText('Variation photo thumbnail');
    await expect.poll(() => photo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });

  test('a photo picked for a new variation shows a preview', async ({ page }) => {
    await page.goto(`/jobs/${jobId}/variations/new`);
    await page.waitForLoadState('networkidle');
    await page.locator('input[type="file"]').setInputFiles({ name: 'photo.png', mimeType: 'image/png', buffer: PIXEL });
    const preview = page.getByAltText('Preview');
    await expect.poll(() => preview.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
  });

  test("changing the email on a job that isn't yours is refused", async ({ page }) => {
    const response = await page.request.patch(`/api/jobs/${crypto.randomUUID()}`, {
      data: { client_email: 'new@example.com' },
    });
    expect(response.status()).toBe(404);
  });

  async function fillSignForm(page: Page) {
    await page.goto(`/sign/${signToken}`);
    await page.getByPlaceholder('John Smith').fill('Test Client');
    const canvas = page.locator('canvas').first();
    await canvas.scrollIntoViewIfNeeded();
    const box = (await canvas.boundingBox())!;
    await page.mouse.move(box.x + 40, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 140, box.y + 60, { steps: 8 });
    await page.mouse.up();
  }

  test('retrying a failed signature uses a new security token', async ({ page }) => {
    const tokens: string[] = [];
    await page.route('**/api/sign', (route) => {
      tokens.push(route.request().postDataJSON().csrfToken);
      return route.fulfill({ status: 500, json: { message: 'Simulated failure' } });
    });
    await fillSignForm(page);

    for (let i = 1; i <= 2; i++) {
      await page.getByRole('button', { name: 'Sign and agree' }).click();
      await expect.poll(() => tokens.length).toBe(i);
      await expect(page.getByText('Simulated failure')).toBeVisible();
    }
    expect(tokens[0]).toBeTruthy();
    expect(tokens[1]).toBeTruthy();
    expect(tokens[1]).not.toBe(tokens[0]);
  });

  test('the signer is told when their confirmation email failed', async ({ page }) => {
    await page.route('**/api/sign', (route) =>
      route.fulfill({ json: { success: true, emailWarning: 'Simulated email warning' } })
    );
    await fillSignForm(page);
    await page.getByRole('button', { name: 'Sign and agree' }).click();

    await expect(page.getByText('Your signature has been saved')).toBeVisible();
    await expect(page.getByText('Simulated email warning')).toBeVisible();
  });
});
