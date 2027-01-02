import { test, expect } from '@playwright/test';

// /about had no link from any page a visitor could reach before launch.
test.describe('Getting to the about page', () => {
  test('footer link opens /about', async ({ page }) => {
    await page.goto('/login');
    await page.getByRole('contentinfo').getByRole('link', { name: 'How it works' }).click();
    await expect(page).toHaveURL(/\/about$/);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Variation order tracking for UK contractors');
  });

  // The banner used to sit on top of the footer links until it was dismissed.
  test('cookie banner does not cover the footer on a phone', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto('/about');
    const banner = page.getByRole('alertdialog', { name: 'Cookie consent' });
    await expect(banner).toBeVisible();
    await page.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));

    await expect(async () => {
      const footerBox = await page.getByRole('contentinfo').boundingBox();
      const bannerBox = await banner.boundingBox();
      expect(footerBox!.y + footerBox!.height).toBeLessThanOrEqual(bannerBox!.y + 1);
    }).toPass({ timeout: 5000 });
  });

  test('"Back to home" stays on screen while scrolling', async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 812 });
    await page.goto('/about');
    const back = page.getByRole('link', { name: 'Back to home' });
    for (const fraction of [0.5, 1]) {
      await page.evaluate((f) => window.scrollTo(0, document.documentElement.scrollHeight * f), fraction);
      await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(500);
      await expect(back).toBeInViewport({ ratio: 1 });
    }
    await expect(back).toHaveAttribute('href', '/');
  });
});
