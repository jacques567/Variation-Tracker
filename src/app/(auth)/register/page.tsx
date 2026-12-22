'use client'

import { useState } from 'react'
import Link from 'next/link'
import { Spinner } from '@/components/ui/Spinner'
import { OAuthButtons } from '@/components/auth/OAuthButtons'

/** Clean up Supabase's "field: Message" format and map known errors to user-friendly copy. */
function parseSignupError(apiError: string | undefined, status: number): string {
  if (!apiError) return 'Sign up failed. Please try again.'

  if (status === 500) {
    return 'Something went wrong on our end. Please try again.'
  }

  if (status === 409) {
    return 'An account with this email already exists. Try signing in instead.'
  }

  if (status === 429) {
    return 'Too many sign up attempts. Check your email for a link from us, or try again in an hour.'
  }

  // Strip Supabase "field: " prefix (e.g. "password: Password must contain...")
  const cleaned = apiError.replace(/^\w+:\s*/, '')

  // Map remaining known patterns
  if (cleaned.toLowerCase().includes('already registered') || cleaned.toLowerCase().includes('already exists')) {
    return 'An account with this email already exists. Try signing in instead.'
  }
  if (cleaned.toLowerCase().includes('unable to validate email') || cleaned.toLowerCase().includes('invalid email')) {
    return 'Please enter a valid email address.'
  }
  if (cleaned.toLowerCase().includes('signup') && cleaned.toLowerCase().includes('disabled')) {
    return 'Sign up is currently unavailable. Please try again later.'
  }
  if (cleaned.toLowerCase().includes('rate limit') || cleaned.toLowerCase().includes('too many signup')) {
    return 'Too many sign up attempts. Check your email for a link from us, or try again in an hour.'
  }

  return cleaned || 'Sign up failed. Please try again.'
}

const PASSWORD_REQUIREMENTS = [
  { label: 'At least 8 characters', test: (pw: string) => pw.length >= 8 },
  { label: 'At least one uppercase letter', test: (pw: string) => /[A-Z]/.test(pw) },
  { label: 'At least one lowercase letter', test: (pw: string) => /[a-z]/.test(pw) },
  { label: 'At least one number', test: (pw: string) => /[0-9]/.test(pw) },
]

export default function RegisterPage() {
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [sentTo, setSentTo] = useState<string | null>(null)
  const [passwordValue, setPasswordValue] = useState('')
  const [passwordTouched, setPasswordTouched] = useState(false)

  const requirementsMet = PASSWORD_REQUIREMENTS.every(r => r.test(passwordValue))

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setError(null)
    setLoading(true)

    const form = new FormData(e.currentTarget)
    const email = form.get('email') as string
    const password = form.get('password') as string
    const fullName = form.get('full_name') as string

    try {
      const res = await fetch('/api/auth/signup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password, full_name: fullName }),
      })

      if (!res.ok) {
        const body = await res.json().catch(() => ({}))
        setError(parseSignupError(body.error, res.status))
        setLoading(false)
        return
      }

      setSentTo(email)
      setLoading(false)
    } catch (err) {
      console.error('Signup error:', err)
      setError('A network error occurred. Please check your connection and try again.')
      setLoading(false)
    }
  }

  if (sentTo) {
    return (
      <div role="status" className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8 text-center">
        <h2 className="text-xl font-semibold text-gray-900 mb-2">Check your email</h2>
        <p className="text-sm text-gray-600">We sent a link to</p>
        <p className="text-sm font-medium text-gray-900 [overflow-wrap:anywhere] my-1">
          {/* A long address wraps before the @, not mid-word. */}
          {sentTo.slice(0, sentTo.lastIndexOf('@'))}
          <wbr />
          {sentTo.slice(sentTo.lastIndexOf('@'))}
        </p>
        <p className="text-sm text-gray-600">Tap it to confirm your email and start your free trial.</p>
        <p className="text-sm text-gray-600 mt-6">
          Nothing there? Check your spam folder, or make sure the address above is right.
        </p>
        <div className="mt-2 flex flex-col items-center">
          <button
            type="button"
            onClick={() => {
              setSentTo(null)
              setPasswordValue('')
              setPasswordTouched(false)
            }}
            className="min-h-11 px-3 text-sm text-blue-600 font-medium hover:underline"
          >
            Sign up again
          </button>
          <Link
            href="/login"
            className="flex min-h-11 items-center px-3 text-sm text-blue-600 font-medium hover:underline"
          >
            Already confirmed? Sign in
          </Link>
        </div>
      </div>
    )
  }

  return (
    <div className="bg-white rounded-2xl shadow-sm border border-gray-200 p-8">
      <h2 className="text-xl font-semibold text-gray-900 mb-6">Create your account</h2>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label htmlFor="full_name" className="block text-sm font-medium text-gray-700 mb-1">
            Full name
          </label>
          <input
            id="full_name"
            name="full_name"
            type="text"
            required
            disabled={loading}
            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            placeholder="Joe Smith"
          />
        </div>

        <div>
          <label htmlFor="email" className="block text-sm font-medium text-gray-700 mb-1">
            Email address
          </label>
          <input
            id="email"
            name="email"
            type="email"
            required
            disabled={loading}
            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            placeholder="joe@example.com"
          />
        </div>

        <div>
          <label htmlFor="password" className="block text-sm font-medium text-gray-700 mb-1">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            required
            disabled={loading}
            value={passwordValue}
            onChange={e => setPasswordValue(e.target.value)}
            onBlur={() => setPasswordTouched(true)}
            className="w-full rounded-lg border border-gray-300 px-3 py-2.5 text-sm bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 disabled:opacity-50"
            placeholder="Create a password"
          />

          {/* Requirements — shown once user starts typing */}
          {(passwordTouched || passwordValue.length > 0) && (
            <ul className="mt-2 space-y-1">
              {PASSWORD_REQUIREMENTS.map(req => {
                const met = req.test(passwordValue)
                return (
                  <li
                    key={req.label}
                    className={`flex items-center gap-1.5 text-xs ${met ? 'text-green-600' : 'text-gray-400'}`}
                  >
                    <span>{met ? '✓' : '○'}</span>
                    {req.label}
                  </li>
                )
              })}
            </ul>
          )}
        </div>

        <div className="flex items-start gap-2">
          <input
            id="accept_terms"
            name="accept_terms"
            type="checkbox"
            required
            disabled={loading}
            className="mt-0.5 h-4 w-4 rounded border-gray-300 text-blue-600 focus:ring-blue-500"
          />
          <label htmlFor="accept_terms" className="text-sm text-gray-600">
            I am 18 or over and agree to the{' '}
            <Link href="/terms" target="_blank" className="text-blue-600 hover:underline">
              Terms
            </Link>{' '}
            and{' '}
            <Link href="/privacy" target="_blank" className="text-blue-600 hover:underline">
              Privacy Policy
            </Link>
            .
          </label>
        </div>

        {error && (
          <p className="text-sm text-red-600 bg-red-50 rounded-lg px-3 py-2">{error}</p>
        )}

        <button
          type="submit"
          disabled={loading || (passwordValue.length > 0 && !requirementsMet)}
          className="w-full flex items-center justify-center gap-2 bg-blue-600 text-white rounded-lg px-4 py-2.5 text-sm font-medium hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
        >
          {loading && <Spinner />}
          {loading ? 'Creating account...' : 'Create account'}
        </button>
      </form>

      <OAuthButtons />

      <p className="text-sm text-gray-500 text-center mt-6">
        Already have an account?{' '}
        <Link href="/login" className="text-blue-600 font-medium hover:underline">
          Sign in
        </Link>
      </p>
    </div>
  )
}
