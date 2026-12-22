import { test, expect } from '@playwright/test';
import { safeNextPath } from '../../src/lib/safe-next-path';

test('safeNextPath keeps paths on this site', () => {
  for (const path of ['/jobs', '/jobs/123?tab=a&b=c#top', '/sign/abc']) {
    expect(safeNextPath(path)).toBe(path);
  }
});

test('safeNextPath rejects anything that could leave this site', () => {
  const bad = ['//evil.com', '/\\evil.com', '/\t/evil.com', '/\n/evil.com', '/.//evil.com', '/..//evil.com', 'https://evil.com', 'javascript:alert(1)', '', null, undefined];
  for (const value of bad) {
    expect(safeNextPath(value), JSON.stringify(value)).toBeNull();
  }
});
