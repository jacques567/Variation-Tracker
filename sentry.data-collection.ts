import type * as Sentry from "@sentry/nextjs";

// @sentry/nextjs v11 collects user info, cookies, headers, request/response bodies,
// URL query params and DB query data by default (v10 sent none of it by default).
// VarTracker handles client names, signatures, emails, passwords and signing tokens,
// so every category is turned off here (path tokens are handled by scrubHooks below). Errors and stack traces still report.
// Change a line only on purpose, after checking what that category would send.
export const dataCollection: NonNullable<Parameters<typeof Sentry.init>[0]>["dataCollection"] = {
  userInfo: false,
  cookies: false,
  httpHeaders: { request: false, response: false },
  httpBodies: [],
  urlQueryParams: false,
  graphQL: { document: false, variables: false },
  genAI: { inputs: false, outputs: false },
  mcp: { inputs: false, outputs: false },
  databaseQueryData: false,
  queues: false,
  stackFrameVariables: false,
};

// Signing links put the token in the URL *path* (/sign/<token>), which
// `urlQueryParams` doesn't touch. Anyone holding an unexpired token can view and
// sign the variation, so it's replaced with "/sign/[token]" in every string
// Sentry sends: request URLs, Next.js request paths, breadcrumbs, span names
// and span attributes. "/api/sign" and "/api/signatures" don't match.
const SIGN_TOKEN = /\/sign\/[^/?#\s"']+/g;

export function scrubSignToken(value: string): string {
  return value.replace(SIGN_TOKEN, "/sign/[token]");
}

function scrubDeep<T>(value: T, depth = 0): T {
  if (typeof value === "string") return scrubSignToken(value) as T;
  if (depth > 8 || value === null || typeof value !== "object") return value;
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = scrubDeep(value[i], depth + 1);
    return value;
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) record[key] = scrubDeep(record[key], depth + 1);
  return value;
}

// Pass to every Sentry.init alongside `dataCollection`.
export const scrubHooks = {
  beforeSend: <E>(event: E): E => scrubDeep(event),
  beforeSendTransaction: <E>(event: E): E => scrubDeep(event),
  beforeBreadcrumb: <B extends { category?: string; data?: Record<string, unknown> }>(breadcrumb: B): B | null => {
    // Logged objects (e.g. a Resend error with the recipient's email) aren't covered
    // by dataCollection, so console breadcrumbs are dropped entirely.
    if (breadcrumb.category === "console") return null;
    // Fetch/XHR breadcrumb URLs keep their path but lose the query string
    // (Supabase filters like ?email=eq.… live there).
    if (typeof breadcrumb.data?.url === "string") {
      breadcrumb.data.url = breadcrumb.data.url.split("?")[0];
    }
    return scrubDeep(breadcrumb);
  },
};
