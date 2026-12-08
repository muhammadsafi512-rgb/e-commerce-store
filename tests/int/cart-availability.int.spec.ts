import { describe, expect, it } from 'vitest'

import {
  CART_UNAVAILABLE_CODE,
  availabilityFromShortages,
  cartAvailability,
  hasStockProblem,
  shortagesFromError,
  stockNoticeText,
  worstAvailability,
} from '@/pricing/cartAvailability'

const variantLine = (inventory: unknown, quantity = 1, ids = { product: 1, variant: 7 }) => ({
  product: { id: ids.product, inventory: 999 },
  quantity,
  variant: { id: ids.variant, inventory },
})

const productLine = (inventory: unknown, quantity = 1, id = 2) => ({
  product: { id, inventory },
  quantity,
})

describe('cartAvailability', () => {
  it('marks a sold-out variant, using the variant stock and not the product stock', () => {
    expect(cartAvailability([variantLine(0)])).toEqual([{ available: 0, status: 'sold_out' }])
  })

  it('marks a line short when the quantity is above the stock', () => {
    expect(cartAvailability([variantLine(2, 3)])).toEqual([{ available: 2, status: 'limited' }])
  })

  it('is ok when the quantity equals the stock', () => {
    expect(cartAvailability([variantLine(3, 3)])).toEqual([{ available: 3, status: 'ok' }])
  })

  it('handles a product without a variant', () => {
    expect(cartAvailability([productLine(0)])[0]?.status).toBe('sold_out')
    expect(cartAvailability([productLine(5, 2)])[0]?.status).toBe('ok')
  })

  it('treats negative stock (oversold) as sold out with 0 available', () => {
    expect(cartAvailability([variantLine(-2)])).toEqual([{ available: 0, status: 'sold_out' }])
  })

  it('never reports a line short when stock is not tracked or not loaded', () => {
    expect(cartAvailability([variantLine(null)])[0]?.status).toBe('ok')
    expect(cartAvailability([variantLine(undefined)])[0]?.status).toBe('ok')
    expect(cartAvailability([variantLine('0')])[0]?.status).toBe('ok')
    expect(cartAvailability([{ product: 5, quantity: 1, variant: 7 }])[0]?.status).toBe('ok')
  })

  it('adds up lines that share one stock', () => {
    const items = [variantLine(3, 2), variantLine(3, 2)]

    expect(cartAvailability(items).map((line) => line.status)).toEqual(['limited', 'limited'])
  })

  it('keeps lines of different variants apart', () => {
    const items = [variantLine(2, 2, { product: 1, variant: 7 }), variantLine(2, 2, { product: 1, variant: 8 })]

    expect(cartAvailability(items).map((line) => line.status)).toEqual(['ok', 'ok'])
  })

  it('returns one entry per line, in order, and survives junk', () => {
    expect(cartAvailability(undefined)).toEqual([])
    expect(cartAvailability([null, 'x', {}]).map((line) => line.status)).toEqual(['ok', 'ok', 'ok'])
    expect(cartAvailability([variantLine(0), null, variantLine(9)]).map((l) => l.status)).toEqual([
      'sold_out',
      'ok',
      'ok',
    ])
  })

  it('treats a missing or invalid quantity as 1', () => {
    expect(cartAvailability([{ ...variantLine(0), quantity: undefined }])[0]?.status).toBe('sold_out')
    expect(cartAvailability([variantLine(1, 0)])[0]?.status).toBe('ok')
  })
})

const serverMessage = (items: unknown, code: unknown = CART_UNAVAILABLE_CODE) =>
  JSON.stringify({ cause: { code, items }, message: 'x' })

describe('shortagesFromError', () => {
  it('reads the lines the server named', () => {
    const items = [
      { available: 0, product: 1, requested: 1, variant: 7 },
      { available: 2, product: 4, requested: 3 },
    ]

    expect(shortagesFromError(serverMessage(items))).toEqual(items)
  })

  it('is null for other errors and for text that is not JSON', () => {
    expect(shortagesFromError(serverMessage([], 'DiscountCodeRejected'))).toBeNull()
    expect(shortagesFromError('Error initiating payment.')).toBeNull()
    expect(shortagesFromError(undefined)).toBeNull()
    expect(shortagesFromError('{"cause":null}')).toBeNull()
  })

  it('drops malformed entries but keeps the good ones', () => {
    const result = shortagesFromError(
      serverMessage([
        { available: -1, product: 1, requested: 1 },
        { available: 1.5, product: 1, requested: 2 },
        { available: 0, product: 1, requested: 0 },
        { available: 0, requested: 1 },
        { available: 0, product: 1, requested: 1, variant: {} },
        null,
        { available: 0, product: 3, requested: 1 },
      ]),
    )

    expect(result).toEqual([{ available: 0, product: 3, requested: 1 }])
  })

  it('gives an empty list when the code matches but no items came', () => {
    expect(shortagesFromError(serverMessage(undefined))).toEqual([])
  })
})

describe('availabilityFromShortages', () => {
  const items = [variantLine(10), productLine(10)]

  it('marks the lines the server named, matching variant and product keys', () => {
    const result = availabilityFromShortages(items, [
      { available: 0, product: 1, requested: 1, variant: 7 },
    ])

    expect(result).toEqual([{ available: 0, status: 'sold_out' }, { available: null, status: 'ok' }])
  })

  it('matches ids given as numbers or strings', () => {
    const result = availabilityFromShortages(items, [{ available: 1, product: '2', requested: 4 }])

    expect(result[1]).toEqual({ available: 1, status: 'limited' })
  })

  it('does not mark a variant line by its product id alone', () => {
    const result = availabilityFromShortages(items, [{ available: 0, product: 1, requested: 1 }])

    expect(result[0]?.status).toBe('ok')
  })

  it('returns all ok with no shortages', () => {
    expect(availabilityFromShortages(items, null).every((line) => line.status === 'ok')).toBe(true)
  })
})

describe('worstAvailability, hasStockProblem and stockNoticeText', () => {
  const ok = { available: null, status: 'ok' } as const
  const limited = { available: 2, status: 'limited' } as const
  const soldOut = { available: 0, status: 'sold_out' } as const

  it('keeps the worse status per line and the preferred one on a tie', () => {
    expect(worstAvailability([ok, limited, soldOut], [soldOut, ok, limited])).toEqual([
      soldOut,
      limited,
      soldOut,
    ])

    const preferred = { available: 1, status: 'limited' } as const
    expect(worstAvailability([preferred], [limited])[0]).toBe(preferred)
  })

  it('detects any problem', () => {
    expect(hasStockProblem([ok, ok])).toBe(false)
    expect(hasStockProblem([ok, limited])).toBe(true)
  })

  it('words the notices and shows nothing for a fine line', () => {
    expect(stockNoticeText(soldOut)).toBe('Sold out. Remove it to continue.')
    expect(stockNoticeText(limited)).toBe('Only 2 left. Lower the quantity to continue.')
    expect(stockNoticeText(ok)).toBeNull()
    expect(stockNoticeText(undefined)).toBeNull()
  })
})