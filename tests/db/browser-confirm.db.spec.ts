import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { Payload } from 'payload'

import {
  confirmInBrowser,
  createCatalogItem,
  createCheckout,
  deliverWebhook,
  fakeStripe,
  getCart,
  getOrdersFor,
  getStock,
  getTestPayload,
  getTransaction,
  installStripeStub,
  registerStripeStub,
  uniqueTag,
} from './helpers'

/**
 * The BROWSER path, and the browser racing the webhook, on a REAL Postgres
 * (decision #45, work log step 10b).
 *
 * Step 10a ran our own webhook handler for real. Here the customer's browser step runs for real too:
 * a POST to the plugin's own `confirm-order` endpoint, with the plugin's real `confirmOrder`, its real
 * order finalizer (claim, order, cart, stock, `succeeded`) and our real hooks. Only Stripe is replaced
 * (`installStripeStub` in helpers.ts), so no code from the plugin or from us is skipped.
 *
 * The question these tests answer is the one the 500-then-200 pattern in the Stripe dashboard raised
 * (decision #37): when the browser and the webhook arrive together, is there still exactly ONE order
 * and ONE stock decrement?
 */

let payload: Payload

beforeAll(async () => {
  payload = await getTestPayload()
})

beforeEach(() => {
  installStripeStub()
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

describe('the browser path on its own', () => {
  it('creates one order with the snapshot and breakdown, decrements stock once, and answers with the order', async () => {
    const { checkout, item } = await oneLine(10, 2)
    const stripe = registerStripeStub(checkout)

    const { body, status } = await confirmInBrowser(checkout)

    expect(status).toBe(200)
    expect(stripe.calls).toEqual([checkout.paymentIntentID]) // the plugin really asked (our) Stripe stub

    const orders = await getOrdersFor(payload, checkout.transactionID)
    expect(orders).toHaveLength(1)

    const order = orders[0]!
    expect(body.orderID).toBe(order.id)
    expect(body.transactionID).toBe(checkout.transactionID)
    expect(typeof body.accessToken).toBe('string') // the guest's private order link
    expect(order.status).toBe('processing')
    expect(order.amount).toBe(checkout.amount)
    expect(order.customerEmail).toBe(checkout.email.toLowerCase())
    expect(order.items[0]).toMatchObject({ quantity: 2, unitPrice: 2000 })
    expect(order.subtotal).toBe(4000)
    expect(order.shippingTotal).toBe(599)
    expect(order.needsAttention).toBeFalsy()

    const transaction = await getTransaction(payload, checkout.transactionID)
    expect(transaction.status).toBe('succeeded')
    expect(transaction.order).toBe(order.id)

    expect((await getCart(payload, checkout.cartID)).purchasedAt).toBeTruthy()
    expect(await getStock(payload, item.variantID)).toBe(8)
  })

  it('answers a second confirm with the same order and changes nothing (a double click, or a reload)', async () => {
    const { checkout, item } = await oneLine(10, 3)
    registerStripeStub(checkout)

    const first = await confirmInBrowser(checkout)
    const second = await confirmInBrowser(checkout)

    expect(first.status).toBe(200)
    expect(second.status).toBe(200)
    expect(second.body.orderID).toBe(first.body.orderID)
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(7)
  })

  it('two browsers at once (two tabs) make one order and one decrement, and both get that order', async () => {
    const { checkout, item } = await oneLine(10, 2)
    registerStripeStub(checkout, { delayMs: 200 })

    const [a, b] = await Promise.all([confirmInBrowser(checkout), confirmInBrowser(checkout)])

    expect([a.status, b.status]).toEqual([200, 200])
    expect(a.body.orderID).toBe(b.body.orderID)
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(8)
  })
})

describe('the browser refuses what Stripe or the buyer do not support, and writes nothing', () => {
  const expectNothingWritten = async (checkout: Awaited<ReturnType<typeof oneLine>>['checkout'], variantID: number, stock: number) => {
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(0)
    expect((await getTransaction(payload, checkout.transactionID)).status).toBe('pending')
    expect((await getCart(payload, checkout.cartID)).purchasedAt).toBeFalsy()
    expect(await getStock(payload, variantID)).toBe(stock)
  }

  it('a payment Stripe has not completed', async () => {
    const { checkout, item } = await oneLine(10, 1)
    registerStripeStub(checkout, { status: 'requires_payment_method' })

    const { status } = await confirmInBrowser(checkout)

    expect(status).toBe(500)
    await expectNothingWritten(checkout, item.variantID, 10)
  })

  it('an amount that is not the one on the transaction', async () => {
    const { checkout, item } = await oneLine(10, 1)
    registerStripeStub(checkout, { amount: checkout.amount - 1 })

    expect((await confirmInBrowser(checkout)).status).toBe(500)
    await expectNothingWritten(checkout, item.variantID, 10)
  })

  it('a guest who is not the one who started the checkout (another email)', async () => {
    const { checkout, item } = await oneLine(10, 1)
    registerStripeStub(checkout)

    const { status } = await confirmInBrowser(checkout, { customerEmail: `other-${uniqueTag()}@example.com` })

    expect(status).toBe(500)
    await expectNothingWritten(checkout, item.variantID, 10)
  })

  it('a wrong cart secret: the cart cannot be read, so nothing is settled', async () => {
    const { checkout, item } = await oneLine(10, 1)
    registerStripeStub(checkout)

    const { status } = await confirmInBrowser(checkout, { secret: 'not-the-secret' })

    expect(status).toBeGreaterThanOrEqual(400)
    await expectNothingWritten(checkout, item.variantID, 10)
  })

  it('a PaymentIntent that no transaction belongs to', async () => {
    const { checkout, item } = await oneLine(10, 1)
    const stranger = { ...checkout, paymentIntentID: `pi_unknown_${uniqueTag()}` }
    registerStripeStub(stranger)

    expect((await confirmInBrowser(stranger)).status).toBe(500)
    await expectNothingWritten(checkout, item.variantID, 10)
  })
})

describe('the browser and the webhook together (decisions #20, #37)', () => {
  it('arriving at the same moment: one order, one decrement, and the browser always gets the order', async () => {
    // Four rounds with different waits inside Stripe's lookup, so the browser reaches the claim first in
    // some, the webhook in others, and both together in the rest. Either order must end the same way.
    const waits = [
      { browser: 100, webhook: 350 },
      { browser: 350, webhook: 100 },
      { browser: 200, webhook: 200 },
      { browser: 200, webhook: 200 },
    ]

    for (const wait of waits) {
      const { checkout, item } = await oneLine(20, 2)
      registerStripeStub(checkout, { delayMs: wait.browser })
      const webhookStripe = fakeStripe(checkout, { delayMs: wait.webhook })

      const [browser, webhook] = await Promise.allSettled([
        confirmInBrowser(checkout),
        deliverWebhook(payload, checkout, webhookStripe.stripe),
      ])

      // The customer's page must always end with their order, whoever won the claim.
      expect(browser.status).toBe('fulfilled')
      const answer = (browser as PromiseFulfilledResult<Awaited<ReturnType<typeof confirmInBrowser>>>).value
      expect(answer.status).toBe(200)

      const orders = await getOrdersFor(payload, checkout.transactionID)
      expect(orders).toHaveLength(1)
      expect(answer.body.orderID).toBe(orders[0]!.id)
      expect(await getStock(payload, item.variantID)).toBe(18)
      expect((await getTransaction(payload, checkout.transactionID)).status).toBe('succeeded')

      // The webhook may have thrown (Stripe would retry later), as seen in the dashboard. It must never
      // have made a second order, and its retry must find the work done and change nothing.
      if (webhook.status === 'rejected') {
        expect(String((webhook.reason as Error).message)).toMatch(/status "processing"|succeeded|pending/)
      }

      await deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)
      expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
      expect(await getStock(payload, item.variantID)).toBe(18)
    }
  })

  it('the webhook first, then the browser: the browser gets the order the webhook made', async () => {
    const { checkout, item } = await oneLine(10, 1)
    registerStripeStub(checkout)

    await deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)
    const { body, status } = await confirmInBrowser(checkout)

    const orders = await getOrdersFor(payload, checkout.transactionID)
    expect(status).toBe(200)
    expect(orders).toHaveLength(1)
    expect(body.orderID).toBe(orders[0]!.id)
    expect(await getStock(payload, item.variantID)).toBe(9)
  })

  it('the browser first, then the webhook: the webhook does nothing and does not ask Stripe', async () => {
    const { checkout, item } = await oneLine(10, 1)
    registerStripeStub(checkout)

    await confirmInBrowser(checkout)
    const late = fakeStripe(checkout)
    await deliverWebhook(payload, checkout, late.stripe)

    expect(late.calls).toHaveLength(0)
    expect(await getOrdersFor(payload, checkout.transactionID)).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(9)
  })

  it('counts a discount code once when both paths run together', async () => {
    const item = await createCatalogItem(payload, { inventory: 10, price: 2000 })
    const code = `B${uniqueTag()}`.toUpperCase()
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
    registerStripeStub(checkout, { delayMs: 200 })

    await Promise.allSettled([
      confirmInBrowser(checkout),
      deliverWebhook(payload, checkout, fakeStripe(checkout, { delayMs: 200 }).stripe),
    ])
    await deliverWebhook(payload, checkout, fakeStripe(checkout).stripe)

    const after: any = await payload.findByID({ collection: 'discount-codes', id: created.id, overrideAccess: true })
    const orders = await getOrdersFor(payload, checkout.transactionID)

    expect(after.redemptions).toBe(1)
    expect(orders).toHaveLength(1)
    expect(orders[0]!.discountCode).toBe(code)
    expect(orders[0]!.amount).toBe(2000 - 500 + 599)
  })

  it('the last unit bought by two customers, one paying through the browser and one through the webhook', async () => {
    const item = await createCatalogItem(payload, { inventory: 1, price: 2000 })
    const line = { productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }
    const viaBrowser = await createCheckout(payload, { lines: [line] })
    const viaWebhook = await createCheckout(payload, { lines: [line] })
    registerStripeStub(viaBrowser, { delayMs: 150 })

    const results = await Promise.allSettled([
      confirmInBrowser(viaBrowser),
      deliverWebhook(payload, viaWebhook, fakeStripe(viaWebhook, { delayMs: 150 }).stripe),
    ])
    // A delivery that failed for any reason is simply sent again, as Stripe would.
    if (results[1].status === 'rejected') await deliverWebhook(payload, viaWebhook, fakeStripe(viaWebhook).stripe)

    const first = await getOrdersFor(payload, viaBrowser.transactionID)
    const second = await getOrdersFor(payload, viaWebhook.transactionID)

    expect(first).toHaveLength(1)
    expect(second).toHaveLength(1)
    expect(await getStock(payload, item.variantID)).toBe(-1)

    // Exactly one of the two orders is flagged, with the oversold reason.
    const flagged = [first[0]!, second[0]!].filter((order) => order.needsAttention === true)
    expect(flagged).toHaveLength(1)
    expect(String(flagged[0]!.attentionReason)).toContain('oversold')
  })
})