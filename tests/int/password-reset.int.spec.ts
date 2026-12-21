import type { EmailAdapter } from 'payload'

import { afterEach, describe, expect, it, vi } from 'vitest'

import { requestPasswordReset } from '@/components/forms/ResetPasswordForm/resetPassword'
import { Users } from '@/collections/Users'
import { deferPasswordReset } from '@/email/deferPasswordReset'
import {
  PASSWORD_RESET_SUBJECT,
  passwordResetHTML,
  passwordResetURL,
} from '@/email/passwordResetEmail'

const message = { to: 'a@example.com', subject: PASSWORD_RESET_SUBJECT, html: 'secret-link' }

function setup(send: () => Promise<unknown>) {
  const sendEmail = vi.fn(send)
  const error = vi.fn()
  const tasks: Array<() => Promise<void>> = []
  const base = (() => ({
    name: 'fake',
    defaultFromAddress: 'from@example.com',
    defaultFromName: 'Shop',
    sendEmail,
  })) as unknown as EmailAdapter
  const adapter = deferPasswordReset(base, (task) => tasks.push(task)) as EmailAdapter
  const email = adapter({ payload: { logger: { error } } } as never)
  return { email, sendEmail, error, tasks }
}

describe('passwordResetURL', () => {
  it('points at the storefront page, not the admin', () => {
    expect(passwordResetURL('abc123', 'https://shop.example')).toBe(
      'https://shop.example/reset-password?token=abc123',
    )
  })

  it('escapes the token and ignores a trailing slash on the site URL', () => {
    expect(passwordResetURL('a b&c', 'https://shop.example/')).toBe(
      'https://shop.example/reset-password?token=a+b%26c',
    )
  })

  it('puts that link in the email', () => {
    expect(passwordResetHTML('abc', 'https://shop.example')).toContain(
      'href="https://shop.example/reset-password?token=abc"',
    )
  })
})

describe('Users reset email config', () => {
  afterEach(() => vi.unstubAllEnvs())

  const forgot = (Users.auth as Exclude<typeof Users.auth, boolean | undefined>).forgotPassword!

  it('uses our subject, a one hour expiry and the configured site URL', async () => {
    vi.stubEnv('NEXT_PUBLIC_SERVER_URL', 'https://shop.example')
    expect(forgot.expiration).toBe(3600000)
    expect(await forgot.generateEmailSubject!({} as never)).toBe(PASSWORD_RESET_SUBJECT)
    const html = await forgot.generateEmailHTML!({
      token: 'tok',
      req: { headers: new Headers({ host: 'evil.example' }) },
    } as never)
    expect(html).toContain('https://shop.example/reset-password?token=tok')
    expect(html).not.toContain('evil.example')
  })
})

describe('deferPasswordReset', () => {
  it('does not wait for, or send before, the scheduled task', async () => {
    const { email, sendEmail, tasks } = setup(async () => {})
    await email.sendEmail(message)
    expect(sendEmail).not.toHaveBeenCalled()
    expect(tasks).toHaveLength(1)
    await tasks[0]!()
    expect(sendEmail).toHaveBeenCalledWith(message)
  })

  it('logs a failed send without the message, and does not throw', async () => {
    const { email, error, tasks } = setup(async () => {
      throw new Error('403')
    })
    await expect(email.sendEmail(message)).resolves.toBeUndefined()
    await expect(tasks[0]!()).resolves.toBeUndefined()
    expect(error).toHaveBeenCalledOnce()
    expect(JSON.stringify(error.mock.calls)).not.toContain('secret-link')
  })

  it('passes every other email straight through, errors included', async () => {
    const { email, sendEmail, tasks } = setup(async () => {
      throw new Error('boom')
    })
    await expect(email.sendEmail({ ...message, subject: 'Your order' })).rejects.toThrow('boom')
    expect(sendEmail).toHaveBeenCalledOnce()
    expect(tasks).toHaveLength(0)
  })

  it('keeps the adapter details, and leaves "no adapter" alone', () => {
    const { email } = setup(async () => {})
    expect(email.defaultFromAddress).toBe('from@example.com')
    expect(deferPasswordReset(undefined)).toBeUndefined()
  })
})

describe('requestPasswordReset', () => {
  const answer = (status: number, body: unknown = {}) =>
    vi.fn(async () => new Response(JSON.stringify(body), { status }))

  it('posts the token and password to the same origin and returns the user', async () => {
    const fetcher = answer(200, { user: { id: 7 } })
    const result = await requestPasswordReset({ token: 't', password: 'p' }, fetcher)
    expect(result).toEqual({ ok: true, user: { id: 7 } })
    expect(fetcher).toHaveBeenCalledWith(
      '/api/users/reset-password',
      expect.objectContaining({
        method: 'POST',
        credentials: 'include',
        body: JSON.stringify({ password: 'p', token: 't' }),
      }),
    )
  })

  it.each([
    [403, 'link'],
    [400, 'other'],
    [500, 'other'],
  ])('reads status %i as "%s"', async (status, reason) => {
    expect(await requestPasswordReset({ token: 't', password: 'p' }, answer(status))).toEqual({
      ok: false,
      reason,
    })
  })

  it('does not throw when the network fails', async () => {
    const fetcher = vi.fn(async () => {
      throw new Error('offline')
    })
    expect(await requestPasswordReset({ token: 't', password: 'p' }, fetcher)).toEqual({
      ok: false,
      reason: 'other',
    })
  })
})