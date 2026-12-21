import { getServerSideURL } from '@/utilities/getURL'

/** Also used by `deferPasswordReset` to recognise this email. Keep them in step. */
export const PASSWORD_RESET_SUBJECT = 'Reset your Cartwright password'

/**
 * The link always uses the configured site URL, never the request's Host header:
 * a forged Host must not be able to send the token to another site.
 */
export function passwordResetURL(token: string, baseURL: string = getServerSideURL()): string {
  const url = new URL('/reset-password', baseURL)
  url.searchParams.set('token', token)
  return url.toString()
}

export function passwordResetHTML(token: string, baseURL?: string): string {
  const url = passwordResetURL(token, baseURL)

  return [
    '<p>We received a request to reset the password for your Cartwright account.</p>',
    `<p><a href="${url}">Choose a new password</a></p>`,
    '<p>The link works once and expires after one hour.</p>',
    '<p>If you did not ask for this, ignore this email. Your password has not changed.</p>',
  ].join('\n')
}