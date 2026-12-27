/**
 * Fetches a security token for one request. The server accepts each token once
 * and for an hour at most, so ask for a new one per request and never store it.
 */
export async function fetchCsrfToken(): Promise<string> {
  const res = await fetch('/api/csrf-token')
  if (!res.ok) throw new Error(`Security token request failed (${res.status})`)
  const { csrfToken } = await res.json()
  return csrfToken
}
