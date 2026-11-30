import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

import {
  createCatalogItem,
  createCheckout,
  deliverWebhook,
  fakeStripe,
  getCart,
  getOrdersFor,
  getStock,
  getTestPayload,
  getTransaction,
  settleDirectly,
  uniqueTag,
} from './helpers'

/**
 * Payment settlement against a REAL Postgres (decision #44, work log step 10).
 *
 * The unit tests in `tests/int` use a fake Payload and cannot prove what only a database can:
 * that two deliveries at the same moment still make ONE order and ONE stock decrement, that a failure
 * halfway through really rolls everything back, and that the hooks that run inside settlement see
 * each other's writes. Here the real `payment_intent.succeeded` handler, real settlement, real hooks
 * and real collections run on the test database. Only Stripe is faked.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getTestPayload()
})

afterEach(() => {
  vi.restoreAllMocks()
})

const oneLine = async (inventory: number, quantity: number, price = 2000) => {
  const item = await createCatalogItem(payload, { inventory, price })
  const checkout = await createCheckout(payload, {
    lines: [{ productID: item.productID, quantity, unitPrice: price, variantID: item.variantID }],
  })

  return { checkout, item }
}

describe('a webhook-only settlement (the customer closed the tab after paying)', () => {
  it('creates one order with the snapshot and breakdown, decrements stock once, and marks everything settled', async () => {
    const { checkout, item } = await oneLine(10, 2)
    const { stripe } = fakeStripe(checkout)

    await deliverWebhook(payload, checkout, stripe)

    const orders = await getOrdersFor(payload, checkout.transactionID)
    expect(orders).toHaveLength(1)

    const order = orders[0]!
    expect(order.status).toBe('processing')
    expect(order.amount).toBe(checkout.amount)
    expect(order.currency).toBe('USD')
    expect(order.customerEmail).toBe(checkout.email.toLowerCase())
    expect(order.items).toHaveLength(1)
    expect(order.items[0]).toMatchObject({ quantity: 2, unitPrice: 2000 })
    expect(order.subtotal).toBe(4000)
    expect(order.shippingTotal).toBe(599)
    expect(order.discountTotal).toBe(0)
    expect(order.needsAttention).toBeFalsy()

    const transaction = await getTransaction(payload, checkout.transactionID)
    expect(transaction.status).toBe('succeeded')
    expect(transaction.order).toBe(order.id)

    expect((await getCart(payload, checkout.cartID)).purchasedAt).toBeTruthy()
    expect(await getStock(payload, item.variantID)).toBe(8)
  })

  it('does nothing the second time it is delivered', async () => {
    const { checkout, item } = await oneLine(10, 3)

    await deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)

    const again = fakeStripe(checkout)
    await deliverWebhook(payload, checkout, again.stripe)

    expect(again.calls).toHaveLength(0) // already settled: it did not even ask Stripe
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(7)
  })
})

describe('two deliveries at the same moment (decision #37)', () => {
  it('make exactly one order and one stock decrement', async () => {
    const { checkout, item } = await oneLine(10, 2)
    // Both deliveries wait inside Stripe's lookup, so both are past the "is it pending" check
    // when they race for the claim. The second one has to wait for the first one's row lock.
    const a = fakeStripe(checkout, { delayMs: 200 })
    const b = fakeStripe(checkout, { delayMs: 200 })

    const results = await Promise.allSettled([
      deliverWebhook(payload, checkout, a.stripe),
      deliverWebhook(payload, checkout, b.stripe),
    ])

    expect(results.map((r) => r.status)).toEqual(['fulfilled', 'fulfilled'])
    expect(a.calls).toHaveLength(1)
    expect(b.calls).toHaveLength(1) // both really got past the pre-checks
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect((await getTransaction(payload, checkout.transactionID)).status).toBe('succeeded')
    expect(await getStock(payload, item.variantID)).toBe(8)
  })

  it('stay at one order and one decrement with five deliveries at once, repeated three times', async () => {
    for (let round = 0; round < 3; round++) {
      const { checkout, item } = await oneLine(20, 1)

      const results = await Promise.allSettled(
        Array.from({ length: 5 }, () => deliverWebhook(payload, checkout, fakeStripe(checkout, { delayMs: 150 }).stripe)),
      )

      expect(results.filter((r) => r.status === 'rejected')).toEqual([])
      expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
      expect(await getStock(payload, item.variantID)).toBe(19)
    }
  })

  it('count a discount code once', async () => {
    const item = await createCatalogItem(payload, { inventory: 10, price: 2000 })
    const code = `T${uniqueTag()}`.toUpperCase()
    const created: any = await payload.create({
      collection: 'discount-codes',
      data: { active: true, code, maxRedemptions: 10, type: 'fixed', value: 500 } as never,
      overrideAccess: true,
    })
    const checkout = await createCheckout(payload, {
      discount: 500,
      discountCode: code,
      lines: [{ productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }],
    })

    await Promise.all([
      deliverWebhook(payload, checkout, fakeStripe(checkout, { delayMs: 150 }).stripe),
      deliverWebhook(payload, checkout, fakeStripe(checkout, { delayMs: 150 }).stripe),
    ])
    await deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)

    const after: any = await payload.findByID({ collection: 'discount-codes', id: created.id, overrideAccess: true })
    expect(after.redemptions).toBe(1)

    const order = (await getOrdersFor(payload, checkout.transactionID))[0]!
    expect(order.discountCode).toBe(code)
    expect(order.discountTotal).toBe(500)
    expect(order.amount).toBe(2000 - 500 + 599)
  })
})

describe('the last unit sold twice (decisions #24, #35)', () => {
  it('creates both orders, takes stock to -1, and flags exactly the second one', async () => {
    const item = await createCatalogItem(payload, { inventory: 1, price: 2000 })
    const line = { productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }
    // Both customers passed the stock check and both pay.
    const first = await createCheckout(payload, { lines: [line] })
    const second = await createCheckout(payload, { lines: [line] })

    const results = await Promise.allSettled([
      deliverWebhook(payload, first, fakeStripe(first, { delayMs: 150 }).stripe),
      deliverWebhook(payload, second, fakeStripe(second, { delayMs: 150 }).stripe),
    ])
    expect(results.filter((r) => r.status === 'rejected')).toEqual([])

    const orders = [
      ...(await getOrdersFor(payload, first.transactionID)),
      ...(await getOrdersFor(payload, second.transactionID)),
    ]
    expect(orders).toHaveLength(2)
    expect(await getStock(payload, item.variantID)).toBe(-1)

    const flagged = orders.filter((order) => order.needsAttention)
    expect(flagged).toHaveLength(1)
    expect(flagged[0]!.attentionReason).toContain(`Variant ${item.variantID} is oversold: stock is now -1.`)
  })
})

describe('a failure halfway through settlement rolls everything back', () => {
  it('leaves no order, no stock change and no purchased cart, then settles normally on the retry', async () => {
    const { checkout, item } = await oneLine(10, 2)

    // Let the claim, the order insert and the cart update happen, then fail at the stock decrement.
    const real = payload.db.updateOne.bind(payload.db)
    vi.spyOn(payload.db, 'updateOne').mockImplementation(async (args: any) => {
      if (args.collection === 'variants') throw new Error('simulated failure after the order was created')
      return real(args)
    })

    await expect(deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)).rejects.toThrow(
      'simulated failure after the order was created',
    )

    vi.restoreAllMocks()

    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(0)
    expect((await getTransaction(payload, checkout.transactionID)).status).toBe('pending')
    expect((await getCart(payload, checkout.cartID)).purchasedAt ?? null).toBeNull()
    expect(await getStock(payload, item.variantID)).toBe(10)

    // Stripe retries the delivery: now it works, once.
    await deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)

    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(8)
  })

  it('writes nothing when Stripe disagrees with the transaction', async () => {
    const { checkout, item } = await oneLine(10, 1)

    await expect(deliverWebhook(payload, checkout, fakeStripe(checkout, { amount: checkout.amount + 1 }).stripe)).rejects.toThrow(
      'Stripe amount does not match the transaction amount',
    )

    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(0)
    expect((await getTransaction(payload, checkout.transactionID)).status).toBe('pending')
    expect(await getStock(payload, item.variantID)).toBe(10)
  })
})

describe('the claim (decision #37)', () => {
  it('refuses a transaction that is not pending, and writes nothing', async () => {
    const { checkout, item } = await oneLine(10, 1)
    // Anything other than `pending` (cancelled, failed, expired) must never be settled, even if it has no order.
    await payload.db.updateOne({
      collection: 'transactions',
      data: { status: 'cancelled' } as never,
      id: checkout.transactionID,
    })

    expect(await settleDirectly(payload, checkout)).toEqual({ settled: false })

    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(0)
    expect((await getTransaction(payload, checkout.transactionID)).status).toBe('cancelled')
    expect(await getStock(payload, item.variantID)).toBe(10)
  })

  it('settles a pending transaction once when called directly, and the second call changes nothing', async () => {
    const { checkout, item } = await oneLine(10, 4)

    const first = await settleDirectly(payload, checkout)
    const second = await settleDirectly(payload, checkout)

    expect(first.settled).toBe(true)
    expect(second).toEqual({ settled: false })
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(6)
  })
})