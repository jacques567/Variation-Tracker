import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { createClient, createServiceRoleClient } from '@/lib/supabase/server'
import { checkRateLimit } from '@/lib/rate-limit'
import { extractClientIp } from '@/lib/csrf'
import { sendConfirmationLink } from '@/lib/email-confirmation'
import { Errors } from '@/lib/errors'
import { logSecurityEvent } from '@/lib/security-event-logger'

const MAX_LOGIN_ATTEMPTS = 5
const LOCKOUT_DURATION_MINUTES = 15

const LoginSchema = z.object({
  email: z.string().email('Invalid email format').toLowerCase(),
  password: z.string().min(1, 'Password required').max(128, 'Invalid password'),
})

export async function POST(request: NextRequest) {
  // IP-based throttle — independent of the per-account lockout below. Stops
  // credential stuffing across many different emails from one IP, and covers
  // emails that don't match any contractor (the per-account lockout can't,
  // since it only runs once a matching row is found).
  const ip = extractClientIp(request.headers.get('x-forwarded-for'), request.headers.get('x-real-ip')) ?? 'unknown'
  if (!(await checkRateLimit(`login:${ip}`, 10, 60_000))) {
    const err = Errors.rateLimited()
    return NextResponse.json(err.toJSON(), { status: err.statusCode })
  }

  try {
    const body = await request.json()
    const { email, password } = LoginSchema.parse(body)

    const supabase = await createClient()
    const rateLimitDb = await createServiceRoleClient()

    // Lockout is per email AND per IP. The old account-wide counter let anyone
    // lock a real user out by typing 5 wrong passwords for their email, and
    // only applied to emails that existed (so it also revealed which did).
    // Counting this IP's recent failures for this email avoids both.
    const lockoutSince = new Date(Date.now() - LOCKOUT_DURATION_MINUTES * 60_000)
    // security_event_logs isn't in the generated Database types yet.
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const { data: recentFailures, error: failureCountError } = await (rateLimitDb as any)
      .from('security_event_logs')
      .select('logged_at')
      .eq('event_type', 'auth.login')
      .eq('status', 'failed')
      .eq('client_ip', ip)
      .eq('metadata->>email', email)
      .gte('logged_at', lockoutSince.toISOString())
      .order('logged_at', { ascending: true })
      .limit(MAX_LOGIN_ATTEMPTS)

    if (failureCountError) {
      // Fail open: the per-IP throttle above still applies.
      console.error('Login lockout check failed:', failureCountError.message)
    } else if ((recentFailures?.length ?? 0) >= MAX_LOGIN_ATTEMPTS) {
      const oldest = new Date(recentFailures[0].logged_at)
      const unlockAt = oldest.getTime() + LOCKOUT_DURATION_MINUTES * 60_000
      const minutesRemaining = Math.max(1, Math.ceil((unlockAt - Date.now()) / 60_000))
      return NextResponse.json(
        {
          error: `Too many failed attempts. Try again in ${minutesRemaining} minute${minutesRemaining !== 1 ? 's' : ''}.`,
          locked: true,
        },
        { status: 429 }
      )
    }

    // Attempt authentication
    const { data, error: authError } = await supabase.auth.signInWithPassword({
      email,
      password,
    })

    // Right password, but they never clicked the link we emailed. Supabase only
    // says this once the password matches, so it can't be used to probe emails.
    // Send a fresh link, since the old one may have expired.
    if (authError?.code === 'email_not_confirmed') {
      let message =
        "Confirm your email before signing in. We couldn't send you a new link just now, so please try again in a few minutes."
      try {
        const result = await sendConfirmationLink(request, { email, password })
        message =
          result === 'sent'
            ? "Confirm your email before signing in. We've just sent you a new link."
            : 'Confirm your email before signing in. Use the link in the last email we sent you, or try again in an hour for a new one.'
      } catch (error) {
        console.error('Resending confirmation failed:', error instanceof Error ? error.message : 'Unknown error')
      }
      return NextResponse.json(
        { error: message, errorCode: 'email_not_confirmed' },
        { status: 403 }
      )
    }

    // If auth failed, record it — the lockout check above counts these rows.
    if (authError) {
      await logSecurityEvent('auth.login', 'failed', {
        errorMessage: authError.message,
        clientIp: ip,
        metadata: { email },
      })

      return NextResponse.json(
        { error: 'Invalid email or password' },
        { status: 401 }
      )
    }

    // Correct password but no contractor profile: the account can sign in but
    // can't do anything (every write hits a foreign-key error). Sign them back
    // out and say so plainly instead of letting them into a broken dashboard.
    // Checked only after a successful sign-in, so it can't be used to probe
    // which emails exist. Looked up by the signed-in user's id (not the typed
    // email) so a profile whose stored email differs still counts.
    const userId = data.user?.id
    const { data: profile, error: profileError } = userId
      ? await rateLimitDb.from('contractors').select('id').eq('id', userId).maybeSingle()
      : { data: null, error: null }

    if (profileError) {
      // Can't tell whether the profile exists — don't lock anyone out on a lookup failure.
      console.error('Profile lookup error:', { code: profileError.code, message: profileError.message })
      await supabase.auth.signOut({ scope: 'local' })
      return NextResponse.json({ error: 'Database error' }, { status: 500 })
    }

    if (!profile) {
      await supabase.auth.signOut({ scope: 'local' })
      await logSecurityEvent('auth.login', 'failed', {
        errorMessage: 'login without contractor profile',
        clientIp: ip,
        metadata: { email, code: 'profile_missing' },
      })
      return NextResponse.json(
        {
          error:
            "Your account setup is incomplete. Please email admin@vartracker.com and we'll sort it out.",
          errorCode: 'profile_missing',
        },
        { status: 403 }
      )
    }

    // Auth succeeded — record the login
    await rateLimitDb
      .from('contractors')
      .update({ last_login_at: new Date().toISOString() })
      .eq('id', profile.id)

    // The real session already lives in httpOnly cookies (set by createClient()'s
    // cookie adapter during signInWithPassword above). Don't also hand the raw
    // access/refresh tokens back in the response body — that's a second exposure
    // surface for no benefit, since nothing on the client needs them directly.
    return NextResponse.json({
      success: true,
      user: data.user ? { id: data.user.id, email: data.user.email } : null,
    })
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fieldErrors = error.issues.map((e: z.ZodIssue) => `${e.path.join('.')}: ${e.message}`)
      return NextResponse.json(
        { error: fieldErrors[0] || 'Validation failed' },
        { status: 400 }
      )
    }
    console.error('Login endpoint error (check logs for details)')
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
