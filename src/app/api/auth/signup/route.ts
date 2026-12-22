import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { checkRateLimit } from '@/lib/rate-limit'
import { extractClientIp } from '@/lib/csrf'
import { sendConfirmationLink } from '@/lib/email-confirmation'
import { isAppOpen } from '@/lib/launch'
import { logSecurityEvent } from '@/lib/security-event-logger'

const SignupSchema = z.object({
  email: z.string().email('Invalid email format').toLowerCase(),
  password: z
    .string()
    .min(8, 'Password must be at least 8 characters')
    .max(128, 'Password must be less than 128 characters')
    .regex(/[A-Z]/, 'Password must contain at least one uppercase letter')
    .regex(/[a-z]/, 'Password must contain at least one lowercase letter')
    .regex(/[0-9]/, 'Password must contain at least one number'),
  full_name: z.string().trim().min(1, 'Full name required').max(255, 'Full name too long'),
})

export async function POST(request: NextRequest) {
  // Same launch switch as the pages: this sends email to whatever address it's given.
  if (!isAppOpen()) {
    return NextResponse.json({ error: 'Sign up is currently disabled.' }, { status: 403 })
  }

  try {
    const ip = extractClientIp(request.headers.get('x-forwarded-for'), request.headers.get('x-real-ip')) ?? 'unknown'
    if (!(await checkRateLimit(`signup:${ip}`, 5, 3600_000))) {
      return NextResponse.json(
        { error: 'Too many signup attempts. Try again later.' },
        { status: 429 }
      )
    }

    const body = await request.json()
    const { email, password, full_name } = SignupSchema.parse(body)

    // The profile is created by the handle_new_user trigger. The free trial starts
    // when they confirm (see startTrialIfNew in /api/auth/callback).
    let result
    try {
      result = await sendConfirmationLink(request, { email, password, fullName: full_name })
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Unknown error'
      console.error('Signup failed:', message)
      await logSecurityEvent('auth.signup', 'failed', {
        errorMessage: message,
        clientIp: ip,
        metadata: { email },
      })
      // Supabase rejected what they typed, so retrying the same details won't help.
      const code = (error as { code?: string } | null)?.code
      if (code === 'weak_password' || code === 'email_address_invalid') {
        return NextResponse.json({ error: message, errorCode: code }, { status: 400 })
      }
      return NextResponse.json(
        { error: "We couldn't send your confirmation email. Please try again.", errorCode: 'confirmation_failed' },
        { status: 502 }
      )
    }

    if (result === 'already_registered') {
      return NextResponse.json(
        { error: 'An account with this email already exists.', errorCode: 'user_already_exists' },
        { status: 409 }
      )
    }

    // Their latest details weren't saved, so don't pretend this signup worked.
    if (result === 'recently_sent') {
      return NextResponse.json(
        { error: 'Too many signup attempts. Try again later.' },
        { status: 429 }
      )
    }

    return NextResponse.json({ success: true })
  } catch (error) {
    if (error instanceof z.ZodError) {
      const fieldErrors = error.issues.map((e: z.ZodIssue) => `${e.path.join('.')}: ${e.message}`)
      return NextResponse.json(
        { error: fieldErrors[0] || 'Validation failed' },
        { status: 400 }
      )
    }
    console.error('Signup endpoint error (check logs for details)')
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    )
  }
}
