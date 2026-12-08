import { describe, expect, it } from 'vitest'

import { calculateShipping } from '@/pricing/calculateShipping'
import { freeShippingProgress } from '@/pricing/freeShippingProgress'

const settings = { flatShippingCents: 599, freeShippingThresholdCents: 7500 }

describe('freeShippingProgress', () => {
  it('says how much is missing under the threshold', () => {
    expect(freeShippingProgress({ settings, subtotal: 5000 })).toEqual({
      flatShippingCents: 599,
      kind: 'remaining',
      percent: 66,
      remainingCents: 2500,
      thresholdCents: 7500,
    })
  })

  it('treats exactly the threshold as free, like the server', () => {
    expect(freeShippingProgress({ settings, subtotal: 7500 })).toMatchObject({
      kind: 'free',
      percent: 100,
    })
  })

  it('is free above the threshold', () => {
    expect(freeShippingProgress({ settings, subtotal: 20000 }).kind).toBe('free')
  })

  it('never shows 100 percent before the threshold is reached', () => {
    const result = freeShippingProgress({ settings, subtotal: 7499 })

    expect(result).toMatchObject({ kind: 'remaining', percent: 99, remainingCents: 1 })
  })

  it('starts at 0 for an empty cart', () => {
    expect(freeShippingProgress({ settings, subtotal: 0 })).toMatchObject({
      kind: 'remaining',
      percent: 0,
      remainingCents: 7500,
    })
  })

  it('says every order ships free when flat shipping is 0', () => {
    expect(
      freeShippingProgress({ settings: { ...settings, flatShippingCents: 0 }, subtotal: 100 }),
    ).toEqual({ kind: 'always_free' })
  })

  it('shows nothing when the settings are missing or invalid', () => {
    for (const bad of [
      null,
      undefined,
      { flatShippingCents: -1, freeShippingThresholdCents: 7500 },
      { flatShippingCents: 599, freeShippingThresholdCents: 0 },
      { flatShippingCents: 5.5, freeShippingThresholdCents: 7500 },
      { flatShippingCents: 599, freeShippingThresholdCents: '7500' },
      { flatShippingCents: 599, freeShippingThresholdCents: 1_000_001 },
    ]) {
      expect(freeShippingProgress({ settings: bad as never, subtotal: 100 })).toEqual({
        kind: 'unavailable',
      })
    }
  })

  it('shows nothing when the subtotal is missing or invalid', () => {
    for (const bad of [undefined, null, '5000', -1, 10.5, Number.NaN, Infinity]) {
      expect(freeShippingProgress({ settings, subtotal: bad })).toEqual({ kind: 'unavailable' })
    }
  })

  it('agrees with the server shipping rule on every amount around the threshold', () => {
    for (const flat of [1, 599]) {
      const s = { flatShippingCents: flat, freeShippingThresholdCents: 7500 }

      for (let subtotal = 0; subtotal <= 8000; subtotal += 1) {
        const shown = freeShippingProgress({ settings: s, subtotal })
        const server = calculateShipping({ discountedSubtotal: subtotal, settings: s })

        expect(server.ok).toBe(true)
        expect(shown.kind === 'free').toBe(server.ok && server.free)
      }
    }
  })
})