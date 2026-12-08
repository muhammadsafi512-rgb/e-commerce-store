// @vitest-environment node
import { afterEach, describe, expect, it, vi } from 'vitest'

import { emailAdapter, hasEmailProvider } from '@/email/emailAdapter'

const build = (env: Record<string, string>) => emailAdapter(env)!({ payload: {} as never })

describe('emailAdapter', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('is off without a key, so Payload keeps the console adapter', () => {
    expect(emailAdapter({})).toBeUndefined()
    expect(emailAdapter({ RESEND_API_KEY: '   ' })).toBeUndefined()
    expect(hasEmailProvider({ RESEND_API_KEY: '' })).toBe(false)
  })

  it('uses the Resend test sender by default', () => {
    const adapter = build({ RESEND_API_KEY: 're_test' })

    expect(adapter.defaultFromAddress).toBe('onboarding@resend.dev')
    expect(adapter.defaultFromName).toBe('Cartwright')
  })

  it('takes the sender from the environment', () => {
    const adapter = build({
      RESEND_API_KEY: 're_test',
      EMAIL_FROM_ADDRESS: 'orders@example.com',
      EMAIL_FROM_NAME: 'Shop',
    })

    expect(adapter.defaultFromAddress).toBe('orders@example.com')
    expect(adapter.defaultFromName).toBe('Shop')
  })

  it('sends to the real recipient with the key', async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response('{"id":"1"}', { status: 200 }))
    vi.stubGlobal('fetch', fetchMock)

    await build({ RESEND_API_KEY: ' re_test ' }).sendEmail({
      to: 'a@example.com',
      subject: 'Hi',
      html: '<p>Hi</p>',
    })

    const [url, init] = fetchMock.mock.calls[0]!
    expect(url).toBe('https://api.resend.com/emails')
    expect(init.headers.Authorization).toBe('Bearer re_test')
    expect(JSON.parse(init.body).to).toBe('a@example.com')
  })
})