import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs/config";

const isDev = process.env.NODE_ENV !== 'production';

const csp = [
  "default-src 'self'",
  // Next.js app-router injects inline flight/hydration scripts, so 'unsafe-inline' is
  // needed here — this still blocks execution of any third-party-hosted script.
  // Dev also needs 'unsafe-eval' for React's dev-mode debugging (never used in production).
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ''}`,
  "style-src 'self' 'unsafe-inline'",
  // blob: covers the local file preview shown while a variation photo is
  // being uploaded (URL.createObjectURL); *.supabase.co covers the photo
  // once it's stored (variation-photos bucket public URLs).
  "img-src 'self' data: blob: https://*.supabase.co",
  "font-src 'self' data:",
  // Supabase client (auth + realtime), Sentry error reporting, and the
  // postcodes.io lookup used by PostcodeLookup (src/components/jobs/PostcodeLookup.tsx).
  // Dev also needs ws://localhost for the webpack-hmr dev socket.
  `connect-src 'self' https://*.supabase.co wss://*.supabase.co https://*.sentry.io https://api.postcodes.io${isDev ? ' ws://localhost:*' : ''}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "object-src 'none'",
].join('; ');

const nextConfig: NextConfig = {
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=()' },
          { key: 'Content-Security-Policy', value: csp },
        ],
      },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  silent: true,
  widenClientFileUpload: true,
  // v11: `disableLogger` became `bundleSizeOptimizations.excludeDebugStatements`
  bundleSizeOptimizations: { excludeDebugStatements: true },
  // v11: `automaticVercelMonitors` moved under `webpack`
  webpack: { automaticVercelMonitors: true },
});
