import { createServiceRoleClient } from '@/lib/supabase/server'
import { isBetaMode } from '@/lib/subscription-evaluation'
import { logSecurityEvent } from '@/lib/security-event-logger'

/**
 * When a trial started now ends.
 *
 * During beta, grant a long trial window instead of maintaining a separate
 * bypass path in evaluateSubscription()/has_active_subscription() — this keeps
 * a single source of truth (real contractor data) for both the app and RLS.
 */
function newTrialEndsAt(): string {
  const trialDays = isBetaMode() ? 365 : 7
  const endsAt = new Date()
  endsAt.setDate(endsAt.getDate() + trialDays)
  return endsAt.toISOString()
}

/**
 * Starts the free trial for a contractor who has never had one.
 *
 * Called from /api/auth/callback, which every new account passes through: email
 * signups when they click the confirmation link, Google signups on return. Until
 * then the profile (created by the handle_new_user trigger) has no status.
 *
 * Safe to call on every sign-in. The filters only match a profile that has never
 * had a trial or subscription: expired trials become 'none' (expire_trials()) and
 * cancelled ones 'canceled', never null, so nobody can restart a trial.
 *
 * Never throws — a failure here must not block sign-in.
 */
export async function startTrialIfNew(userId: string): Promise<void> {
  try {
    // Service role: subscription columns are read-only to users (migration 014).
    const supabase = await createServiceRoleClient()
    const { error } = await supabase
      .from('contractors')
      .update({ subscription_status: 'trialing', trial_ends_at: newTrialEndsAt() })
      .eq('id', userId)
      .is('subscription_status', null)
      .is('trial_ends_at', null)
      .is('subscription_id', null)

    if (error) throw new Error(error.message)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Unknown error'
    console.error('Failed to start trial:', message)
    await logSecurityEvent('auth.signup', 'failed', {
      errorMessage: message,
      contractorId: userId,
      metadata: { stage: 'trial_start' },
    })
  }
}
