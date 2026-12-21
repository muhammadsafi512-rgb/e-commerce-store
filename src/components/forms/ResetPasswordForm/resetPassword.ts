import type { User } from '@/payload-types'

export const MIN_PASSWORD_LENGTH = 8

export type ResetResult =
  | { ok: true; user: User | null }
  | { ok: false; reason: 'link' | 'other' }

/**
 * Calls Payload's own reset endpoint. On success Payload also sets the login cookie.
 * The URL is relative so it works on any host the page is served from.
 */
export async function requestPasswordReset(
  args: { password: string; token: string },
  fetcher: typeof fetch = fetch,
): Promise<ResetResult> {
  try {
    const response = await fetcher('/api/users/reset-password', {
      body: JSON.stringify({ password: args.password, token: args.token }),
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      method: 'POST',
    })

    // 403 is Payload's answer for an unknown, used or expired token.
    if (!response.ok) return { ok: false, reason: response.status === 403 ? 'link' : 'other' }

    const body = (await response.json()) as { user?: User }
    return { ok: true, user: body.user ?? null }
  } catch {
    return { ok: false, reason: 'other' }
  }
}