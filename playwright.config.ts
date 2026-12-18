import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';

// Playwright doesn't read .env.local, but the health-check tests must send the
// same HEALTH_CHECK_SECRET the dev server loads from it. Copy in that one value
// only, so nothing else (e.g. the service-role key global-teardown looks for)
// changes behaviour. CI sets it as a real env var, which wins.
if (!process.env.HEALTH_CHECK_SECRET && existsSync('.env.local')) {
  // Allows an optional `export ` prefix, quotes, and a trailing ` # comment`.
  const match = readFileSync('.env.local', 'utf8').match(
    /^(?:export\s+)?HEALTH_CHECK_SECRET=\s*(?:"([^"]*)"|'([^']*)'|([^\s#]*))/m
  );
  const value = match && (match[1] ?? match[2] ?? match[3]);
  if (value) process.env.HEALTH_CHECK_SECRET = value;
}

export default defineConfig({
  testDir: './tests/e2e',
  globalTeardown: './tests/e2e/global-teardown.ts',
  webServer: {
    command: 'npm run dev',
    url: 'http://localhost:3000',
    reuseExistingServer: !process.env.CI,
    timeout: 120000,
  },
  use: {
    baseURL: 'http://localhost:3000',
  },
  projects: [
    { name: 'chromium', use: { ...devices['Desktop Chrome'] } },
    { name: 'firefox', use: { ...devices['Desktop Firefox'] } },
  ],
});
