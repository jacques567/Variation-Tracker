import { expect, type APIRequestContext } from '@playwright/test';
import { createClient } from '@supabase/supabase-js';

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

export const canSeedUsers = Boolean(url && serviceRoleKey);
export const noSeedReason = 'Missing Supabase service role credentials.';

export function adminClient() {
  return createClient(url!, serviceRoleKey!, {
    auth: { autoRefreshToken: false, persistSession: false },
    // Untyped: tests only touch disposable rows.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  }) as any;
}

/**
 * A made-up IP address, for test.use({ extraHTTPHeaders }). Sign-ins are limited to
 * 10 a minute per IP, so tests sharing one address lock each other out.
 */
export function ownIpHeaders() {
  const part = () => Math.floor(Math.random() * 256);
  return { 'x-forwarded-for': `10.${part()}.${part()}.${part()}` };
}

/**
 * Creates an account directly, without the signup form (which now emails a
 * confirmation link). Use an @example.com address so global-teardown cleans it up.
 */
export async function createTestUser(email: string, password: string, { confirmed = true } = {}): Promise<string> {
  const { data, error } = await adminClient().auth.admin.createUser({
    email,
    password,
    email_confirm: confirmed,
    user_metadata: { full_name: 'Test User' },
  });
  if (error) throw new Error(`Failed to seed user: ${error.message}`);
  return data.user.id;
}

/** Opens an emailed link of the given type, signing `request`'s cookie jar in. */
export async function openEmailLink(
  request: APIRequestContext,
  type: 'magiclink' | 'signup' | 'recovery',
  email: string,
  password?: string
) {
  const { data, error } = await adminClient().auth.admin.generateLink({ type, email, password });
  if (error) throw new Error(`Failed to create ${type} link: ${error.message}`);
  const response = await request.get('/api/auth/callback', {
    params: { type, token_hash: data.properties.hashed_token },
    maxRedirects: 0,
  });
  expect(response.status()).toBe(307);
  return new URL(response.headers()['location']).pathname;
}
