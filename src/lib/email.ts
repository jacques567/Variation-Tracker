import { Resend, type CreateEmailOptions } from 'resend'
import { appUrl } from '@/lib/app-url'
import { formatCurrency, formatDate } from '@/lib/utils'

const FROM_ADDRESS = 'noreply@vartracker.com'

/** Escapes HTML special characters to prevent injection in email templates. */
function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#x27;')
}

function getResendClient(): Resend {
  const key = process.env.RESEND_API_KEY
  if (!key) {
    throw new Error('RESEND_API_KEY is not configured')
  }
  return new Resend(key)
}

export interface SignatureConfirmationParams {
  clientEmail: string
  clientName: string
  jobName: string
  address: string
  description: string
  cost: number // in pence
  signedAt: string
}

/**
 * Sends one notification email and reports whether it went out. Never throws:
 * the caller is finishing a signature or part-way through a batch, and one
 * failed email must not abort either. Callers stamp a notice as sent only when
 * this returns true, so the daily cron can retry the rest.
 */
async function trySend(label: string, message: CreateEmailOptions): Promise<boolean> {
  try {
    const { error } = await getResendClient().emails.send(message)
    if (!error) return true
    console.error(`Failed to send ${label} email:`, error)
  } catch (err) {
    // Covers a missing RESEND_API_KEY and any network-level throw.
    console.error(`Failed to send ${label} email:`, err)
  }
  return false
}

export async function sendSignatureConfirmation(params: SignatureConfirmationParams): Promise<boolean> {
  const { clientEmail, clientName, jobName, address, description, cost, signedAt } = params

  // Escape all dynamic values before HTML interpolation to prevent email injection.
  const safeJobName     = escapeHtml(jobName)
  const safeClientName  = escapeHtml(clientName)
  const safeDescription = escapeHtml(description)
  const safeAddress     = escapeHtml(address)
  const safeCost        = escapeHtml(formatCurrency(cost))
  const safeSignedAt    = escapeHtml(formatDate(signedAt))

  return trySend('signature confirmation', {
    from: FROM_ADDRESS,
    to: clientEmail,
    subject: `Variation authorised — ${jobName}`, // plain text — do not HTML-escape
    html: `
      <!DOCTYPE html>
      <html>
        <head><meta charset="utf-8"></head>
        <body style="font-family: sans-serif; color: #111; max-width: 560px; margin: 0 auto; padding: 32px 16px;">
          <p style="font-size: 14px; color: #555; margin-bottom: 4px;">Variation confirmation</p>
          <h1 style="font-size: 20px; margin: 0 0 24px;">${safeJobName}</h1>

          <p style="font-size: 15px;">Hi ${safeClientName},</p>
          <p style="font-size: 15px;">This is a confirmation that you have authorised the following variation:</p>

          <div style="background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 20px; margin: 24px 0;">
            <p style="margin: 0 0 8px; font-size: 13px; color: #666;">Description of work</p>
            <p style="margin: 0 0 16px; font-size: 15px; font-weight: 500;">${safeDescription}</p>

            <hr style="border: none; border-top: 1px solid #e5e5e5; margin: 16px 0;">

            <table style="width: 100%; font-size: 14px;">
              <tr>
                <td style="color: #666;">Site address</td>
                <td style="text-align: right;">${safeAddress}</td>
              </tr>
              <tr>
                <td style="color: #666; padding-top: 8px;">Additional cost</td>
                <td style="text-align: right; padding-top: 8px; font-weight: 700; font-size: 18px;">${safeCost}</td>
              </tr>
              <tr>
                <td style="color: #666; padding-top: 8px;">Signed at</td>
                <td style="text-align: right; padding-top: 8px;">${safeSignedAt}</td>
              </tr>
            </table>
          </div>

          <p style="font-size: 13px; color: #888;">
            This authorisation was captured electronically. Electronic signatures are admissible as
            evidence under the Electronic Communications Act 2000. Please retain this email for your records.
          </p>
          <p style="font-size: 13px; color: #aaa; margin-top: 32px;">VarTracker · vartracker.com</p>
        </body>
      </html>
    `,
  })
}

export interface VariationExpiryParams {
  contractorEmail: string
  jobName: string
  address: string
  description: string
  cost: number // in pence
  expiresAt: string
}

export interface VariationSignedParams {
  contractorEmail: string
  jobId: string
  jobName: string
  address: string
  description: string
  cost: number // in pence
  signerName: string
  signedAt: string
}

/** Sent to the contractor the moment their client signs a variation. */
export async function sendVariationSignedNotice(params: VariationSignedParams): Promise<boolean> {
  const { contractorEmail, jobId, jobName, address, description, cost, signerName, signedAt } = params

  const safeJobName     = escapeHtml(jobName)
  const safeDescription = escapeHtml(description)
  const safeAddress     = escapeHtml(address)
  const safeCost        = escapeHtml(formatCurrency(cost))
  const safeSignerName  = escapeHtml(signerName)
  const safeSignedAt    = escapeHtml(formatDate(signedAt))

  return trySend('variation signed notice', {
    from: FROM_ADDRESS,
    to: contractorEmail,
    subject: `Signed: ${formatCurrency(cost)} variation on "${jobName}"`, // plain text — do not HTML-escape
    html: `
      <!DOCTYPE html>
      <html>
        <head><meta charset="utf-8"></head>
        <body style="font-family: sans-serif; color: #111; max-width: 560px; margin: 0 auto; padding: 32px 16px;">
          <p style="font-size: 14px; color: #16a34a; margin-bottom: 4px;">Variation signed</p>
          <h1 style="font-size: 20px; margin: 0 0 24px;">${safeJobName}</h1>

          <p style="font-size: 15px;">
            <strong>${safeSignerName}</strong> signed off on this variation on ${safeSignedAt}.
            It now counts towards the job's running total.
          </p>

          <div style="background: #f0fdf4; border: 1px solid #bbf7d0; border-radius: 8px; padding: 20px; margin: 24px 0;">
            <p style="margin: 0 0 8px; font-size: 13px; color: #666;">Description of work</p>
            <p style="margin: 0 0 16px; font-size: 15px; font-weight: 500;">${safeDescription}</p>

            <hr style="border: none; border-top: 1px solid #bbf7d0; margin: 16px 0;">

            <table style="width: 100%; font-size: 14px;">
              <tr>
                <td style="color: #666;">Site address</td>
                <td style="text-align: right;">${safeAddress}</td>
              </tr>
              <tr>
                <td style="color: #666; padding-top: 8px;">Additional cost</td>
                <td style="text-align: right; padding-top: 8px; font-weight: 700; font-size: 18px;">${safeCost}</td>
              </tr>
              <tr>
                <td style="color: #666; padding-top: 8px;">Signed by</td>
                <td style="text-align: right; padding-top: 8px;">${safeSignerName}</td>
              </tr>
            </table>
          </div>

          <p style="font-size: 13px;"><a href="${appUrl}/jobs/${encodeURIComponent(jobId)}" style="color: #2563eb;">View this job in VarTracker →</a></p>
          <p style="font-size: 13px; color: #aaa; margin-top: 32px;">VarTracker · vartracker.com</p>
        </body>
      </html>
    `,
  })
}

/** Sent ~2 days before a signing link expires, so the contractor can chase the client. */
export async function sendVariationExpiryReminder(params: VariationExpiryParams): Promise<boolean> {
  const { contractorEmail, jobName, address, description, cost, expiresAt } = params

  const safeJobName     = escapeHtml(jobName)
  const safeDescription = escapeHtml(description)
  const safeAddress     = escapeHtml(address)
  const safeCost        = escapeHtml(formatCurrency(cost))
  const safeExpiresAt   = escapeHtml(formatDate(expiresAt))

  return trySend('variation expiry reminder', {
    from: FROM_ADDRESS,
    to: contractorEmail,
    subject: `Reminder: signature needed on "${jobName}" by ${formatDate(expiresAt)}`, // plain text — do not HTML-escape
    html: `
      <!DOCTYPE html>
      <html>
        <head><meta charset="utf-8"></head>
        <body style="font-family: sans-serif; color: #111; max-width: 560px; margin: 0 auto; padding: 32px 16px;">
          <p style="font-size: 14px; color: #555; margin-bottom: 4px;">Still awaiting signature</p>
          <h1 style="font-size: 20px; margin: 0 0 24px;">${safeJobName}</h1>

          <p style="font-size: 15px;">
            Your client hasn't signed off on this variation yet, and their signing link expires on
            <strong>${safeExpiresAt}</strong>. A quick nudge now can save you re-issuing the request later.
          </p>

          <div style="background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 20px; margin: 24px 0;">
            <p style="margin: 0 0 8px; font-size: 13px; color: #666;">Description of work</p>
            <p style="margin: 0 0 16px; font-size: 15px; font-weight: 500;">${safeDescription}</p>

            <hr style="border: none; border-top: 1px solid #e5e5e5; margin: 16px 0;">

            <table style="width: 100%; font-size: 14px;">
              <tr>
                <td style="color: #666;">Site address</td>
                <td style="text-align: right;">${safeAddress}</td>
              </tr>
              <tr>
                <td style="color: #666; padding-top: 8px;">Additional cost</td>
                <td style="text-align: right; padding-top: 8px; font-weight: 700; font-size: 18px;">${safeCost}</td>
              </tr>
            </table>
          </div>

          <p style="font-size: 13px;"><a href="${appUrl}/jobs" style="color: #2563eb;">View this job in VarTracker →</a></p>
          <p style="font-size: 13px; color: #aaa; margin-top: 32px;">VarTracker · vartracker.com</p>
        </body>
      </html>
    `,
  })
}

/** Sent once a signing link has expired unsigned, so the contractor knows to re-issue it. */
export async function sendVariationExpiredNotice(params: VariationExpiryParams): Promise<boolean> {
  const { contractorEmail, jobName, address, description, cost, expiresAt } = params

  const safeJobName     = escapeHtml(jobName)
  const safeDescription = escapeHtml(description)
  const safeAddress     = escapeHtml(address)
  const safeCost        = escapeHtml(formatCurrency(cost))
  const safeExpiresAt   = escapeHtml(formatDate(expiresAt))

  return trySend('variation expired notice', {
    from: FROM_ADDRESS,
    to: contractorEmail,
    subject: `Signing link expired — "${jobName}" needs to be re-issued`, // plain text — do not HTML-escape
    html: `
      <!DOCTYPE html>
      <html>
        <head><meta charset="utf-8"></head>
        <body style="font-family: sans-serif; color: #111; max-width: 560px; margin: 0 auto; padding: 32px 16px;">
          <p style="font-size: 14px; color: #555; margin-bottom: 4px;">Signing link expired</p>
          <h1 style="font-size: 20px; margin: 0 0 24px;">${safeJobName}</h1>

          <p style="font-size: 15px;">
            The signing link for this variation expired on <strong>${safeExpiresAt}</strong> without being signed.
            No action was taken and nothing was lost — re-issue the variation from your dashboard to send
            your client a fresh link.
          </p>

          <div style="background: #f9f9f9; border: 1px solid #e5e5e5; border-radius: 8px; padding: 20px; margin: 24px 0;">
            <p style="margin: 0 0 8px; font-size: 13px; color: #666;">Description of work</p>
            <p style="margin: 0 0 16px; font-size: 15px; font-weight: 500;">${safeDescription}</p>

            <hr style="border: none; border-top: 1px solid #e5e5e5; margin: 16px 0;">

            <table style="width: 100%; font-size: 14px;">
              <tr>
                <td style="color: #666;">Site address</td>
                <td style="text-align: right;">${safeAddress}</td>
              </tr>
              <tr>
                <td style="color: #666; padding-top: 8px;">Additional cost</td>
                <td style="text-align: right; padding-top: 8px; font-weight: 700; font-size: 18px;">${safeCost}</td>
              </tr>
            </table>
          </div>

          <p style="font-size: 13px;"><a href="${appUrl}/jobs" style="color: #2563eb;">Re-issue this variation →</a></p>
          <p style="font-size: 13px; color: #aaa; margin-top: 32px;">VarTracker · vartracker.com</p>
        </body>
      </html>
    `,
  })
}

/**
 * Sends the link that confirms a new account's email address.
 *
 * Unlike the notifications above, this throws on failure: without the email the
 * account can't be used, so the person needs to be told to try again.
 */
export async function sendEmailConfirmation({ email, link }: { email: string; link: string }) {
  const resend = getResendClient()
  const safeLink = escapeHtml(link)

  const { error } = await resend.emails.send({
    from: FROM_ADDRESS,
    to: email,
    subject: 'Confirm your email for VarTracker',
    html: `
      <!DOCTYPE html>
      <html>
        <head><meta charset="utf-8"></head>
        <body style="font-family: sans-serif; color: #111; max-width: 560px; margin: 0 auto; padding: 32px 16px;">
          <h1 style="font-size: 20px; margin: 0 0 24px;">Confirm your email</h1>
          <p style="font-size: 15px;">
            Tap the button to confirm this is your email address and open VarTracker.
            Your free trial starts when you confirm.
          </p>
          <p style="margin: 28px 0;">
            <a href="${safeLink}" style="display: inline-block; background: #0057B8; color: #fff; text-decoration: none; font-size: 16px; font-weight: 600; padding: 14px 24px; border-radius: 8px;">Confirm my email</a>
          </p>
          <p style="font-size: 13px; color: #666;">
            Button not working? Copy this link into your browser:<br>
            <a href="${safeLink}" style="color: #0057B8; word-break: break-all;">${safeLink}</a>
          </p>
          <p style="font-size: 13px; color: #666;">
            If the link has expired, sign in with your email and password and we'll send a new one.
          </p>
          <p style="font-size: 13px; color: #666;">
            Didn't sign up for VarTracker just now? Don't tap the link. You can ignore this email.
          </p>
          <p style="font-size: 13px; color: #aaa; margin-top: 32px;">VarTracker · vartracker.com</p>
        </body>
      </html>
    `,
    text: `Confirm your email for VarTracker

Open this link to confirm your email address:
${link}

If the link has expired, sign in with your email and password and we'll send a new one.

Didn't sign up for VarTracker just now? Don't open the link. You can ignore this email.`,
  })

  if (error) throw new Error(`Failed to send confirmation email: ${error.message}`)
}
