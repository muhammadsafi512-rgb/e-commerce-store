import config from '@payload-config'
import { commitTransaction, createLocalReq, getPayload, handleEndpoints, initTransaction, killTransaction, type Payload } from 'payload'
import Stripe from 'stripe'
import { vi } from 'vitest'

import { createPaymentIntentSucceededHandler } from '@/payments/settlement/paymentIntentSucceded'
import { settleTransaction } from '@/payments/settlement/settleTransaction'

/**
 * Shared helpers for the database-backed tests in `tests/db` (decision #44).
 *
 * They talk to a real Payload on the TEST database (see `vitest.db.config.mts`) and build the same
 * rows the real checkout builds, in the same shape the plugin's `initiatePayment` uses, so that the
 * real settlement code, real hooks and real validation run on top of them. Only Stripe is faked.
 *
 * Every helper creates NEW rows with unique names, so tests never depend on each other and never
 * touch data that is already in the test database. Nothing is deleted.
 */

let counter = 0
export const uniqueTag = (): string => `${Date.now().toString(36)}${(++counter).toString(36)}`

export const getTestPayload = async (): Promise<Payload> => {
  // Set only by vitest.db.config.mts, which also points DATABASE_URL at the TEST database. If these specs
  // are ever picked up by another config they would run against whatever DATABASE_URL holds, so stop.
  if (process.env.CARTWRIGHT_DB_TESTS !== 'yes') {
    throw new Error('The tests in tests/db only run through "pnpm test:db" (vitest.db.config.mts), never against DATABASE_URL.')
  }

  const limitMs = Number(process.env.CARTWRIGHT_DB_START_LIMIT_MS) || 100_000
  const startedAt = Date.now()
  console.log('[tests/db] starting Payload; the first start also pushes the schema to the test database and can take a minute...')

  let timer: NodeJS.Timeout | undefined
  const tooSlow = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      reject(
        new Error(
          `Payload did not finish starting within ${Math.round(limitMs / 1000)} seconds. Usual causes: ` +
            '(1) the connection string cannot be reached (wrong branch or password, compute not awake): run "node check-test-db.mjs"; ' +
            '(2) it is the pooled string (host contains "-pooler"): try the direct one; ' +
            '(3) Payload is waiting for an answer to a schema-push question: look in the output above this line for a "data loss" or "rename" prompt.',
        ),
      )
    }, limitMs)
  })

  try {
    const instance = await Promise.race([config.then((resolved) => getPayload({ config: resolved })), tooSlow])
    console.log(`[tests/db] Payload started in ${Math.round((Date.now() - startedAt) / 1000)} s`)

    return instance
  } finally {
    if (timer) clearTimeout(timer)
  }
}

type AnyRecord = Record<string, any>

/** A product with one variant, created through the Local API, then made the "published" main row. */
export const createCatalogItem = async (
  payload: Payload,
  { inventory, price }: { inventory: number; price: number },
): Promise<{ productID: number; unitPrice: number; variantID: number }> => {
  const tag = uniqueTag()

  const type: AnyRecord = await payload.create({
    collection: 'variantTypes',
    data: { label: `Size ${tag}`, name: `size-${tag}` } as never,
    overrideAccess: true,
  })
  const option: AnyRecord = await payload.create({
    collection: 'variantOptions',
    data: { label: `M ${tag}`, value: `m-${tag}`, variantType: type.id } as never,
    overrideAccess: true,
  })
  const product: AnyRecord = await payload.create({
    collection: 'products',
    data: { enableVariants: true, title: `Test mug ${tag}`, variantTypes: [type.id] } as never,
    draft: true,
    overrideAccess: true,
  })
  const variant: AnyRecord = await payload.create({
    collection: 'variants',
    data: { inventory, options: [option.id], priceInUSD: price, priceInUSDEnabled: true, product: product.id } as never,
    draft: true,
    overrideAccess: true,
  })

  // Checkout, settlement and the oversell hook read the MAIN rows (decision #42), and a live shop's
  // rows are published. Write them directly, like the plugin's own stock decrement does.
  await payload.db.updateOne({ collection: 'products', data: { _status: 'published' } as never, id: product.id })
  await payload.db.updateOne({
    collection: 'variants',
    data: { _status: 'published', inventory, priceInUSD: price } as never,
    id: variant.id,
  })

  return { productID: product.id, unitPrice: price, variantID: variant.id }
}

export type CheckoutLine = { productID: number; quantity: number; unitPrice: number; variantID: number }

export type Checkout = {
  amount: number
  cartID: number
  cartSecret: string
  email: string
  items: AnyRecord[]
  paymentIntentID: string
  stripeCustomerID: string
  transactionID: number
}

export type TestCart = { cartID: number; items: AnyRecord[]; secret: string; subtotal: number }

/** A guest cart, and its lines flattened the way the plugin's `initiatePayment` flattens them. */
export const createCart = async (payload: Payload, lines: CheckoutLine[]): Promise<TestCart> => {
  const cart: AnyRecord = await payload.create({
    collection: 'carts',
    data: {
      currency: 'USD',
      items: lines.map((line) => ({ product: line.productID, quantity: line.quantity, variant: line.variantID })),
    } as never,
    overrideAccess: true,
  })

  // Same flattening as the plugin: keep the row's own properties (such as its id), ids for relationships.
  const items = (cart.items as AnyRecord[]).map((item) => {
    const { product, variant, ...custom } = item

    return { ...custom, product: product?.id ?? product, quantity: item.quantity, variant: variant?.id ?? variant }
  })

  return {
    cartID: cart.id,
    items,
    secret: String(cart.secret ?? ''),
    subtotal: lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0),
  }
}

/**
 * What a customer has done by the time Stripe takes the payment: a cart, and a `pending` transaction
 * carrying the price breakdown. It mirrors the plugin's `initiatePayment` and our checkout wrapper:
 * the transaction items are the flattened cart lines (the same list is what goes into the Stripe
 * metadata), and the breakdown reaches the transaction through `req.context`.
 */
export const createCheckout = async (
  payload: Payload,
  {
    discount = 0,
    discountCode = null,
    lines,
    shipping = 599,
  }: { discount?: number; discountCode?: null | string; lines: CheckoutLine[]; shipping?: number },
): Promise<Checkout> => {
  const tag = uniqueTag()
  const { cartID, items, secret, subtotal } = await createCart(payload, lines)
  const amount = subtotal - discount + shipping
  const email = `Buyer-${tag}@Example.com`
  const paymentIntentID = `pi_test_${tag}`
  const stripeCustomerID = `cus_test_${tag}`

  const transaction: AnyRecord = await payload.create({
    collection: 'transactions',
    context: {
      cartwrightPricing: {
        discountCode,
        discountTotal: discount,
        shippingTotal: shipping,
        subtotal,
        total: amount,
      },
    },
    data: {
      amount,
      cart: cartID,
      currency: 'USD',
      customerEmail: email,
      items,
      paymentMethod: 'stripe',
      status: 'pending',
      stripe: { customerID: stripeCustomerID, paymentIntentID },
    } as never,
    overrideAccess: true,
  })

  return { amount, cartID, cartSecret: secret, email, items, paymentIntentID, stripeCustomerID, transactionID: transaction.id }
}

/** A fake Stripe client. `delayMs` keeps each caller waiting inside the handler, to make concurrent calls overlap. */
export const fakeStripe = (
  checkout: Checkout,
  options: { amount?: number; delayMs?: number; status?: string } = {},
) => {
  const retrieve = async (id: string) => {
    if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs))

    return {
      amount: options.amount ?? checkout.amount,
      currency: 'usd',
      customer: checkout.stripeCustomerID,
      id,
      metadata: { cartID: String(checkout.cartID), cartItemsSnapshot: JSON.stringify(checkout.items) },
      status: options.status ?? 'succeeded',
    }
  }
  const calls: string[] = []

  return {
    calls,
    stripe: {
      paymentIntents: {
        retrieve: async (id: string) => {
          calls.push(id)

          return retrieve(id)
        },
      },
    },
  }
}

/**
 * One `payment_intent.succeeded` delivery, as the plugin's webhook endpoint makes it: its own request
 * (so its own database transaction), the real handler, the real commit and rollback. Two calls at
 * the same time are two deliveries at the same time.
 */
export const deliverWebhook = async (
  payload: Payload,
  checkout: Checkout,
  stripe: ReturnType<typeof fakeStripe>['stripe'],
): Promise<void> => {
  const handler = createPaymentIntentSucceededHandler({ commitTransaction, initTransaction, killTransaction })
  const req = await createLocalReq({}, payload)

  await handler({
    event: { data: { object: { id: checkout.paymentIntentID } } },
    req,
    stripe,
  })
}

/** Runs our `settleTransaction` straight on a checkout, in its own database transaction, committed at the end. */
export const settleDirectly = async (payload: Payload, checkout: Checkout) => {
  const req = await createLocalReq({}, payload)
  const shouldCommit = await initTransaction(req)

  try {
    const result = await settleTransaction({
      cartID: checkout.cartID,
      orderData: {
        amount: checkout.amount,
        currency: 'USD',
        customerEmail: checkout.email.toLowerCase(),
        items: checkout.items,
        status: 'processing',
      },
      req,
      transactionID: checkout.transactionID,
    })

    if (shouldCommit) await commitTransaction(req)

    return result
  } catch (error) {
    if (shouldCommit) await killTransaction(req)

    throw error
  }
}

/** Stock as it really is: the main `variants` row, not the admin's draft copy (decision #42). */
export const getStock = async (payload: Payload, variantID: number): Promise<number> => {
  const row: AnyRecord = await payload.findByID({
    collection: 'variants',
    depth: 0,
    id: variantID,
    overrideAccess: true,
  })

  return row.inventory
}

export const getOrdersFor = async (payload: Payload, transactionID: number): Promise<AnyRecord[]> => {
  const result = await payload.find({
    collection: 'orders',
    depth: 0,
    overrideAccess: true,
    pagination: false,
    where: { transactions: { equals: transactionID } },
  })

  return result.docs as AnyRecord[]
}

export const getTransaction = async (payload: Payload, transactionID: number): Promise<AnyRecord> =>
  (await payload.findByID({ collection: 'transactions', depth: 0, id: transactionID, overrideAccess: true })) as AnyRecord

export const getCart = async (payload: Payload, cartID: number): Promise<AnyRecord> =>
  (await payload.findByID({ collection: 'carts', depth: 0, id: cartID, overrideAccess: true })) as AnyRecord

/**
 * Stripe for the BROWSER path (step 10b, decision #45).
 *
 * The plugin's real `confirmOrder` builds its own client with `new Stripe(secretKey)` and calls
 * `paymentIntents.retrieve(id)`, so there is nothing to hand it. Instead the `retrieve` method of
 * the real Stripe package is replaced for the length of a test: the plugin's code runs unchanged,
 * and the answer comes from `registerStripeStub`. A PaymentIntent that was not registered makes
 * `retrieve` throw, so a test can never get a made-up answer by accident. The key in these tests is
 * a dummy, so even if the replacement did not take effect Stripe would refuse the call.
 */
const stripeStubs = new Map<string, (id: string) => Promise<unknown>>()

export const installStripeStub = () => {
  const prototype = (Stripe as any).resources?.PaymentIntents?.prototype

  if (typeof prototype?.retrieve !== 'function') {
    throw new Error('Cannot stub Stripe: this version of the stripe package has no resources.PaymentIntents.retrieve.')
  }

  stripeStubs.clear()

  return vi.spyOn(prototype, 'retrieve').mockImplementation(async (...args: unknown[]) => {
    const id = String(args[0])
    const answer = stripeStubs.get(id)

    if (!answer) throw new Error(`Stripe stub: no fake PaymentIntent registered for ${id}`)

    return answer(id)
  })
}

/** Makes the stubbed Stripe answer for this checkout's PaymentIntent. `calls` lists each lookup. */
export const registerStripeStub = (checkout: Checkout, options: { amount?: number; delayMs?: number; status?: string } = {}) => {
  const fake = fakeStripe(checkout, options)

  stripeStubs.set(checkout.paymentIntentID, (id) => fake.stripe.paymentIntents.retrieve(id))

  return fake
}

/**
 * The customer's browser, after paying: a real POST to the plugin's real `confirm-order` endpoint, routed
 * like any API request (its own request, its own database transaction, real access rules on the cart).
 * A guest: the cart secret and the email are what identify the buyer.
 */
export const confirmInBrowser = async (
  checkout: Checkout,
  overrides: { customerEmail?: string; secret?: string } = {},
): Promise<{ body: AnyRecord; status: number }> => {
  const request = new Request('http://localhost:3000/api/payments/stripe/confirm-order', {
    body: JSON.stringify({
      cartID: checkout.cartID,
      customerEmail: overrides.customerEmail ?? checkout.email,
      paymentIntentID: checkout.paymentIntentID,
      secret: overrides.secret ?? checkout.cartSecret,
    }),
    headers: { 'content-type': 'application/json' },
    method: 'POST',
  })
  const response = await handleEndpoints({ config, request })

  return { body: (await response.json()) as AnyRecord, status: response.status }
}