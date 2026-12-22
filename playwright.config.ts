import { defineConfig, devices } from '@playwright/test';
import { existsSync, readFileSync } from 'fs';

// Playwright doesn't read .env.local, but some tests need values from it:
// HEALTH_CHECK_SECRET (must match the dev server's) and the password of the
// fixed signed-in visual-test account. Copy in only these names, so nothing
// else (e.g. the service-role key global-teardown looks for) changes
// behaviour. A real env var (e.g. set in CI) wins.
const ENV_LOCAL_KEYS = ['HEALTH_CHECK_SECRET', 'E2E_VISUAL_USER_PASSWORD'];
if (existsSync('.env.local')) {
  const envLocal = readFileSync('.env.local', 'utf8');
  for (const key of ENV_LOCAL_KEYS) {
    if (process.env[key]) continue;
    // Allows an optional `export ` prefix, quotes, and a trailing ` # comment`.
    const match = envLocal.match(
      new RegExp(`^(?:export\\s+)?${key}=\\s*(?:"([^"]*)"|'([^']*)'|([^\\s#]*))`, 'm')
    );
    const value = match && (match[1] ?? match[2] ?? match[3]);
    if (value) process.env[key] = value;
  }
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
