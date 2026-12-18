import { test, expect } from '@playwright/test';
import { readdirSync, readFileSync, statSync } from 'fs';
import { join } from 'path';

/**
 * @sentry/nextjs v11 collects personal data by default. Every Sentry.init must pass
 * the shared `dataCollection` config and `scrubHooks` from sentry.data-collection.ts,
 * or that runtime silently goes back to sending request bodies, cookies and tokens.
 */
const ROOT = process.cwd();
const SKIP = new Set(['node_modules', '.next', '.git', 'test-results', 'playwright-report', '.claude']);

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    if (SKIP.has(name)) return [];
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx|js|mjs)$/.test(name) ? [path] : [];
  });
}

test('every Sentry.init passes dataCollection and scrubHooks', () => {
  const inits = sourceFiles(ROOT).filter((f) => /Sentry\.init\(\s*\{/.test(readFileSync(f, 'utf8')));
  expect(inits.length).toBeGreaterThanOrEqual(3);
  for (const file of inits) {
    const src = readFileSync(file, 'utf8');
    expect(src, `${file} must pass dataCollection`).toMatch(/^\s+dataCollection,$/m);
    expect(src, `${file} must spread scrubHooks`).toMatch(/^\s+\.\.\.scrubHooks,$/m);
  }
});
