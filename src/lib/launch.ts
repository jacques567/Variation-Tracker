import { isBetaMode } from '@/lib/subscription-evaluation'

// The launch switch. Until APP_LAUNCHED=true is set on the live Vercel project
// (Production) and it is redeployed, vartracker.com only shows the coming-soon
// page and /login, /register and /forgot-password redirect to it.
//
// One-way in practice: turning it back off also blocks existing customers from
// signing in. To stop new signups after launch, disable them in Supabase Auth.
export function isAppOpen(): boolean {
  return isBetaMode() || process.env.APP_LAUNCHED === 'true'
}
