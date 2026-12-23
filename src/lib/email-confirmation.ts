import type { NextRequest } from 'next/server'
import { appUrl } from '@/lib/app-url'
import { sendEmailConfirmation } from '@/lib/email'
import { checkRateLimit } from '@/lib/rate-limit'
import { isBetaMode } from '@/lib/subscription-evaluation'
import { createServiceRoleClient } from '@/lib/supabase/server'

export type ConfirmationResult =
  | 'sent'
  | 'already_registered'
  // This address has had several links recently. The last one still works.
  | 'recently_sent'

const MAX_EMAILS_PER_HOUR = 3

/**
 * Creates the account if needed and emails a link that confirms the address.
 *
 * We send the email ourselves instead of using Supabase's signUp(), so it's
 * branded and doesn't depend on Supabase's mail settings. Supabase refuses
 * password sign-in until the link is clicked. "Confirm email" must still be ON
 * in the Supabase dashboard: with it off, calling Supabase's own signup endpoint
 * directly creates an already-confirmed account and skips all of this.
 *
 * Throws if the account can't be created or the email can't be sent. Retrying is
 * safe: an unconfirmed account is reused.
 */
export async function sendConfirmationLink(
  request: NextRequest,
  { email, password, fullName }: { email: string; password: string; fullName?: string }
): Promise<ConfirmationResult> {
  // Per address, on top of the callers' per-IP limits, so this can't be used to
  // flood someone else's inbox. Checked first because creating a new link
  // cancels the previous one.
  if (!(await checkRateLimit(`confirm-email:${email}`, MAX_EMAILS_PER_HOUR, 3600_000))) {
    return 'recently_sent'
  }

  const token = await createConfirmationToken({ email, password, fullName })
  if (!token) return 'already_registered'

  const link = new URL('/api/auth/callback', linkOrigin(request))
  link.searchParams.set('type', 'signup')
  link.searchParams.set('token_hash', token)
  await sendEmailConfirmation({ email, link: link.toString() })
  return 'sent'
}

/**
 * Creates the account if needed and returns the token for its confirmation link,
 * or null if the address already has a confirmed account.
 * Exported so the tests can check the exact token we email.
 */
export async function createConfirmationToken({
  email,
  password,
  fullName,
}: {
  email: string
  password: string
  fullName?: string
}): Promise<string | null> {
  const supabase = await createServiceRoleClient()
  const generateLink = () =>
    supabase.auth.admin.generateLink({
      type: 'signup',
      email,
      password,
      options: fullName ? { data: { full_name: fullName } } : undefined,
    })

  const { data, error } = await generateLink()
  if (error) {
    if (error.code === 'email_exists' || error.code === 'user_already_exists') return null
    throw error
  }
  if (!fullName) return data.properties.hashed_token

  // If an unconfirmed account already existed, generateLink() keeps its OLD
  // password and name. Overwrite them: otherwise someone could sign up with
  // another person's email first, and their password would still work after the
  // real owner signed up and confirmed.
  const { error: passwordError } = await supabase.auth.admin.updateUserById(data.user.id, { password })
  if (passwordError) throw passwordError
  const { error: nameError } = await supabase
    .from('contractors')
    .update({ full_name: fullName })
    .eq('id', data.user.id)
  if (nameError) throw new Error(nameError.message)

  // Changing the password cancels every open link for the account, including the
  // one just created, so the link we email has to be made after it.
  const { data: fresh, error: freshError } = await generateLink()
  if (freshError) throw freshError
  return fresh.properties.hashed_token
}

// On Vercel, never build the link from the request: its Host header comes from
// the caller, and the link carries a sign-in token.
function linkOrigin(request: NextRequest): string {
  if (process.env.VERCEL_ENV === 'preview' && process.env.VERCEL_URL) {
    return `https://${process.env.VERCEL_URL}`
  }
  // The beta site's NEXT_PUBLIC_APP_URL is the live site. Confirming there would
  // sign testers in to the wrong site, with a 7-day trial instead of a year.
  if (isBetaMode() && process.env.VERCEL_PROJECT_PRODUCTION_URL) {
    return `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}`
  }
  return process.env.VERCEL_ENV ? appUrl : request.nextUrl.origin
}
