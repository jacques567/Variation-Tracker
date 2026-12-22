const BASE = 'http://internal.invalid'

/**
 * Returns `next` as a path on this site, or null if it could lead anywhere else.
 *
 * Checking for a leading "/" and not "//" isn't enough: browsers also read
 * "/\evil.com" and "/<tab>/evil.com" as https://evil.com. So parse it the way a
 * browser would, then check that it stayed put.
 */
export function safeNextPath(next: string | null | undefined): string | null {
  if (!next?.startsWith('/')) return null
  try {
    const url = new URL(next, BASE)
    // The second check covers "/.//evil.com", whose path parses to "//evil.com".
    if (url.origin !== BASE || url.pathname.startsWith('//')) return null
    return url.pathname + url.search + url.hash
  } catch {
    return null
  }
}
