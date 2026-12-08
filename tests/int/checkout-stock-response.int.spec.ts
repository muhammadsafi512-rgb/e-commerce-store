import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'

import { describe, expect, it, vi } from 'vitest'

import { CART_UNAVAILABLE_CODE, withCheckoutValidation } from '@/payments/withCheckoutValidation'
import {
  CheckoutStockError,
  CheckoutValidationError,
  validateCheckoutCart,
} from '@/payments/validateCheckoutCart'
import { shortagesFromError } from '@/pricing/cartAvailability'

type Doc = Record<string, unknown>

const published = (doc: Doc): Doc => ({ _status: 'published', ...doc })

/** A fake payload with just what checkout validation reads. */
const makePayload = (docs: Record<string, Doc>) => {
  const logger = { error: vi.fn(), warn: vi.fn() }

  const payload = {
    findByID: vi.fn(async ({ collection, id }: { collection: string; id: number | string }) => {
      const doc = docs[`${collection}:${id}`]

      if (!doc) throw Object.assign(new Error('Not Found'), { status: 404 })

      return doc
    }),
    findGlobal: vi.fn(async () => ({ flatShippingCents: 599, freeShippingThresholdCents: 7500 })),
    logger,
  }

  return payload
}

const catalog = {
  'products:1': published({ enableVariants: true, id: 1 }),
  'products:2': published({ enableVariants: false, id: 2, inventory: 5, priceInUSD: 2000 }),
  'products:3': published({ enableVariants: true, id: 3 }),
  'variants:7': published({ id: 7, inventory: 0, priceInUSD: 6500, product: 1 }),
  'variants:8': published({ id: 8, inventory: 1, priceInUSD: 3000, product: 3 }),
  'variants:9': published({ id: 9, inventory: 10, priceInUSD: 3000, product: 3 }),
}

const makeAdapter = () => {
  const initiatePayment = vi.fn(async () => ({ clientSecret: 'secret', message: 'ok' }))

  return {
    adapter: { initiatePayment, name: 'stripe' } as unknown as PaymentAdapter,
    initiatePayment,
  }
}

const run = async (items: unknown[], docs: Record<string, Doc> = catalog) => {
  const payload = makePayload(docs)
  const { adapter, initiatePayment } = makeAdapter()

  const args = {
    data: { cart: { id: 1, items, subtotal: 1 }, currency: 'USD' },
    req: { context: {}, data: {}, payload },
  }

  const result = await withCheckoutValidation(adapter).initiatePayment(args as never)

  return { initiatePayment, payload, result: result as Record<string, unknown> }
}

describe('validateCheckoutCart stock errors', () => {
  it('throws a CheckoutStockError that is still a CheckoutValidationError, with the old message', async () => {
    const payload = makePayload(catalog)

    const error = await validateCheckoutCart({
      currency: 'USD',
      items: [{ product: 1, quantity: 1, variant: 7 }],
      payload: payload as never,
    }).catch((e: unknown) => e)

    expect(error).toBeInstanceOf(CheckoutStockError)
    expect(error).toBeInstanceOf(CheckoutValidationError)
    expect((error as Error).message).toBe('variant:7 has 0 in stock but 1 were requested')
    expect((error as CheckoutStockError).shortages).toEqual([
      { available: 0, product: 1, requested: 1, variant: 7 },
    ])
  })

  it('lists every short line, not only the first', async () => {
    const payload = makePayload(catalog)

    const error = (await validateCheckoutCart({
      currency: 'USD',
      items: [
        { product: 1, quantity: 1, variant: 7 },
        { product: 3, quantity: 4, variant: 8 },
        { product: 2, quantity: 1 },
      ],
      payload: payload as never,
    }).catch((e: unknown) => e)) as CheckoutStockError

    expect(error.shortages).toEqual([
      { available: 0, product: 1, requested: 1, variant: 7 },
      { available: 1, product: 3, requested: 4, variant: 8 },
    ])
  })

  it('adds up the quantity of duplicate lines before comparing', async () => {
    const payload = makePayload(catalog)

    const error = (await validateCheckoutCart({
      currency: 'USD',
      items: [
        { product: 3, quantity: 1, variant: 8 },
        { product: 3, quantity: 1, variant: 8 },
      ],
      payload: payload as never,
    }).catch((e: unknown) => e)) as CheckoutStockError

    expect(error.shortages).toEqual([{ available: 1, product: 3, requested: 2, variant: 8 }])
  })

  it('reports an oversold (negative) stock as 0 available', async () => {
    const payload = makePayload({ ...catalog, 'variants:7': published({ id: 7, inventory: -3, priceInUSD: 6500, product: 1 }) })

    const error = (await validateCheckoutCart({
      currency: 'USD',
      items: [{ product: 1, quantity: 1, variant: 7 }],
      payload: payload as never,
    }).catch((e: unknown) => e)) as CheckoutStockError

    expect(error.shortages[0]?.available).toBe(0)
  })
})

describe('withCheckoutValidation with a sold-out cart', () => {
  it('answers with the lines that are short and creates no payment', async () => {
    const { initiatePayment, payload, result } = await run([
      { product: 1, quantity: 1, variant: 7 },
      { product: 3, quantity: 4, variant: 8 },
    ])

    expect(initiatePayment).not.toHaveBeenCalled()
    expect(result.clientSecret).toBeUndefined()
    expect(result.pricing).toBeUndefined()

    const shortages = shortagesFromError(result.error)

    expect(shortages).toEqual([
      { available: 0, product: 1, requested: 1, variant: 7 },
      { available: 1, product: 3, requested: 4, variant: 8 },
    ])
    expect(JSON.parse(result.error as string).cause.code).toBe(CART_UNAVAILABLE_CODE)
    expect(payload.logger.warn).toHaveBeenCalledWith(
      expect.objectContaining({ msg: 'Checkout blocked: variant:7 has 0 in stock but 1 were requested' }),
    )
  })

  it('returns only ids and counts, nothing else about the products', async () => {
    const { result } = await run([{ product: 1, quantity: 1, variant: 7 }])
    const body = JSON.parse(result.error as string)

    expect(Object.keys(body.cause.items[0]).sort()).toEqual(['available', 'product', 'requested', 'variant'])
  })

  it('still lets a cart with enough stock through, with its pricing', async () => {
    const { initiatePayment, result } = await run([
      { product: 3, quantity: 2, variant: 9 },
      { product: 2, quantity: 1 },
    ])

    expect(initiatePayment).toHaveBeenCalledTimes(1)
    expect(result.clientSecret).toBe('secret')
    expect(result.error).toBeUndefined()
    expect(result.pricing).toMatchObject({ subtotal: 8000, shippingTotal: 0, total: 8000 })
  })

  it('still throws for a failure that is not about stock', async () => {
    const draft = { ...catalog, 'products:2': { ...catalog['products:2'], _status: 'draft' } }

    await expect(run([{ product: 2, quantity: 1 }], draft)).rejects.toBeInstanceOf(
      CheckoutValidationError,
    )
    await expect(run([{ product: 2, quantity: 1 }], draft)).rejects.not.toBeInstanceOf(
      CheckoutStockError,
    )
  })
})