import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import LaunchVideo from '@/components/ui/LaunchVideo'
import { isAppOpen } from '@/lib/launch'
import { isBetaMode } from '@/lib/subscription-evaluation'

const description =
  'VarTracker helps contractors log change orders, notify clients, and collect electronic sign-offs — all in one place. Built for electricians, plumbers, builders, and anyone managing construction jobs.'

function LandingPage({ open }: { open: boolean }) {
  return (
    <div className="min-h-screen flex flex-col items-center justify-center px-4 py-6" style={{ backgroundColor: '#0d1b2a' }}>
      <div className="flex flex-col items-center text-center max-w-3xl w-full gap-6">
        <LaunchVideo />
        {open ? <LaunchedCopy /> : <ComingSoonCopy />}
      </div>
    </div>
  )
}

function ComingSoonCopy() {
  return (
    <div className="space-y-3">
      <h1 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">
        Coming Soon
      </h1>
      <p className="text-lg text-blue-300 font-medium">
        Track variations. Get client sign-offs.
      </p>
      <p className="text-sm text-gray-400 leading-relaxed max-w-sm mx-auto">{description}</p>
      <Link
        href="/about"
        className="mx-auto flex min-h-11 w-fit items-center rounded-lg border border-blue-300/50 px-5 text-sm font-medium text-blue-300 transition-colors hover:border-white hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        How it works
      </Link>
    </div>
  )
}

// The button comes before the description so it's on screen without scrolling
// on a phone, where the video takes most of the height.
function LaunchedCopy() {
  return (
    <div className="flex w-full flex-col items-center gap-4">
      <h1 className="text-2xl sm:text-4xl font-semibold text-white tracking-tight">
        Track variations. Get client sign-offs.
      </h1>
      <Link
        href="/register"
        className="flex min-h-12 w-full max-w-sm items-center justify-center rounded-lg bg-[#0057B8] px-5 py-3 text-base font-medium text-white transition-colors hover:bg-[#004a9e] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
      >
        Start your 7-day free trial
      </Link>
      <p className="text-sm text-gray-400">
        No card needed. £15/month after the trial, cancel any time.
      </p>
      <p className="text-sm text-gray-400 leading-relaxed max-w-sm">{description}</p>
      <div className="flex items-center gap-6 text-sm font-medium text-blue-300">
        <Link href="/login" className="flex min-h-11 items-center hover:text-white hover:underline">
          Sign in
        </Link>
        <Link href="/about" className="flex min-h-11 items-center hover:text-white hover:underline">
          How it works
        </Link>
      </div>
    </div>
  )
}

export default async function RootPage() {
  if (isBetaMode()) {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (user) {
      redirect('/jobs')
    } else {
      redirect('/login')
    }
  }

  return <LandingPage open={isAppOpen()} />
}
