import { beforeEach, describe, expect, it, vi } from 'vitest'

import {
  RESEND_COOLDOWN_MS,
  resetOrderEmailCooldown,
  sendOrderAccessLink,
} from '@/email/orderAccessEmail'

const order = { id: 34, accessToken: 'secret-token', customerEmail: 'buyer@example.com' }

const fakePayload = (docs: unknown[] = [order]) => ({
  find: vi.fn().mockResolvedValue({ docs }),
  sendEmail: vi.fn().mockResolvedValue(undefined),
  logger: { info: vi.fn(), error: vi.fn() },
})

type Fake = ReturnType<typeof fakePayload>

const send = (payload: Fake, extra: Record<string, unknown> = {}) =>
  sendOrderAccessLink({
    payload: payload as never,
    email: 'buyer@example.com',
    orderID: '34',
    serverURL: 'https://shop.example.com/',
    now: 1_000_000,
    ...extra,
  })

const logged = (payload: Fake) =>
  JSON.stringify([payload.logger.info.mock.calls, payload.logger.error.mock.calls])

describe('sendOrderAccessLink', () => {
  beforeEach(() => resetOrderEmailCooldown())

  it('emails the private link to the address on the order', async () => {
    const payload = fakePayload()

    expect(await send(payload)).toBe('sent')

    const message = payload.sendEmail.mock.calls[0]![0]
    const url =
      'https://shop.example.com/orders/34?email=buyer%40example.com&accessToken=secret-token'
    expect(message.to).toBe('buyer@example.com')
    expect(message.subject).toBe('Access your order #34')
    expect(message.text).toContain(url)
    expect(message.html).toContain(url.replace('&', '&amp;'))
  })

  it('looks the order up by id AND email', async () => {
    const payload = fakePayload()

    await send(payload, { email: '  buyer@example.com ', orderID: ' #34 ' })

    expect(payload.find.mock.calls[0]![0].where).toEqual({
      and: [{ id: { equals: 34 } }, { customerEmail: { equals: 'buyer@example.com' } }],
    })
  })

  it('mails the address saved on the order, not the typed one', async () => {
    const payload = fakePayload()

    await send(payload, { email: 'Buyer@Example.com' })

    expect(payload.sendEmail.mock.calls[0]![0].to).toBe('buyer@example.com')
  })

  it('never writes the token to the log by default', async () => {
    const payload = fakePayload()

    await send(payload)

    expect(logged(payload)).not.toContain('secret-token')
  })

  it('logs the link only when asked to (local development)', async () => {
    const payload = fakePayload()

    await send(payload, { logLink: true })

    expect(logged(payload)).toContain('secret-token')
  })

  it('sends nothing when no order matches', async () => {
    const payload = fakePayload([])

    expect(await send(payload)).toBe('not_found')
    expect(payload.sendEmail).not.toHaveBeenCalled()
  })

  it.each([
    ['', '34'],
    ['buyer@example.com', ''],
    ['buyer@example.com', 'abc'],
    ['buyer@example.com', '34 or 1=1'],
    ['buyer@example.com', '99999999999'],
    [`${'a'.repeat(260)}@example.com`, '34'],
    [undefined, '34'],
    ['buyer@example.com', 34],
  ])('rejects bad input without a query (%#)', async (email, orderID) => {
    const payload = fakePayload()

    expect(await send(payload, { email, orderID })).toBe('invalid_input')
    expect(payload.find).not.toHaveBeenCalled()
  })

  it('sends one email per order per cooldown', async () => {
    const payload = fakePayload()

    expect(await send(payload)).toBe('sent')
    expect(await send(payload, { now: 1_000_000 + RESEND_COOLDOWN_MS - 1 })).toBe('cooldown')
    expect(await send(payload, { now: 1_000_000 + RESEND_COOLDOWN_MS })).toBe('sent')
    expect(payload.sendEmail).toHaveBeenCalledTimes(2)
  })

  it('sends one email when two requests arrive together', async () => {
    const payload = fakePayload()

    const outcomes = await Promise.all([send(payload), send(payload)])

    expect(outcomes.sort()).toEqual(['cooldown', 'sent'])
    expect(payload.sendEmail).toHaveBeenCalledTimes(1)
  })

  it('does not throw when sending fails, and allows a retry at once', async () => {
    const payload = fakePayload()
    payload.sendEmail.mockRejectedValueOnce(new Error('Error sending email: 403'))

    expect(await send(payload)).toBe('failed')
    expect(logged(payload)).not.toContain('secret-token')
    expect(await send(payload)).toBe('sent')
  })

  it('does not throw when the lookup fails', async () => {
    const payload = fakePayload()
    payload.find.mockRejectedValueOnce(new Error('database down'))

    expect(await send(payload)).toBe('failed')
    expect(payload.sendEmail).not.toHaveBeenCalled()
  })
})