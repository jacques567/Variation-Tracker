import type { NextRequest } from 'next/server'

// Public base URL of the site. Used for metadata, sitemap and robots.
export const appUrl = process.env.NEXT_PUBLIC_APP_URL
  ? process.env.NEXT_PUBLIC_APP_URL.startsWith('http')
    ? process.env.NEXT_PUBLIC_APP_URL
    : `https://${process.env.NEXT_PUBLIC_APP_URL}`
  : 'https://www.vartracker.com'

/**
 * Where Stripe sends people back to. Preview deployments use their own address,
 * so testing there never lands on the live site.
 */
export function returnBaseUrl(request: NextRequest): string {
  const { VERCEL_ENV, VERCEL_URL } = process.env
  if (VERCEL_ENV === 'preview' && VERCEL_URL) return `https://${VERCEL_URL}`
  if (process.env.NEXT_PUBLIC_APP_URL) return appUrl
  if (VERCEL_URL) return `https://${VERCEL_URL}`
  return request.headers.get('origin') ?? `https://${request.headers.get('host')}`
}
