export function formatCurrency(pence: number): string {
  return new Intl.NumberFormat('en-GB', {
    style: 'currency',
    currency: 'GBP',
  }).format(pence / 100)
}

// Every date is shown on the UK calendar. The server runs on UTC, which is still
// "yesterday" between midnight and 1am in British Summer Time.
export const UK_TIMEZONE = 'Europe/London'

export function formatDate(dateString: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    timeZone: UK_TIMEZONE,
  }).format(new Date(dateString))
}

/** Today's UK date as YYYY-MM-DD, the format date inputs need. */
export function todayInUk(): string {
  return new Intl.DateTimeFormat('sv-SE', { timeZone: UK_TIMEZONE }).format(new Date())
}

/**
 * Signatures are legal records, so these always carry an explicit timezone and
 * contractor and client read the same moment in time.
 *
 * Full date + time with an explicit timezone label, e.g.
 * "24 July 2026 at 14:03:21 BST". Used wherever a signature timestamp is
 * shown, so the in-app record and the exported PDF always match.
 */
export function formatDateTime(dateString: string): string {
  return new Intl.DateTimeFormat('en-GB', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: UK_TIMEZONE,
    timeZoneName: 'short',
  })
    .format(new Date(dateString))
    .replace(', ', ' at ')
}

/** Short human-quotable reference for a record, e.g. "A1B2C3D4". */
export function formatReference(id: string): string {
  return id.slice(0, 8).toUpperCase()
}
