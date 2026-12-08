import { beforeAll, describe, expect, it } from 'vitest'
import { createLocalReq, type Payload } from 'payload'

import { withCheckoutValidation } from '@/payments/withCheckoutValidation'
import { CheckoutValidationError } from '@/payments/validateCheckoutCart'
import { getShippingSettings } from '@/pricing/getShippingSettings'
import { calculateShipping } from '@/pricing/calculateShipping'

import { createCart, createCatalogItem, getTestPayload, uniqueTag, type TestCart } from './helpers'

/**
 * The checkout wrapper against a REAL database (decisions #21, #34, #39, #41, work log step 10).
 *
 * `withCheckoutValidation` runs for real: it re-reads products and variants, applies a real discount
 * code, reads the real `site-settings` global, and puts the price breakdown on `req.context`. Only
 * the payment adapter underneath is replaced by a stand-in that does what the plugin's
 * `initiatePayment` does with the database: it creates the pending transaction through
 * `payload.create({ ..., req })` at the cart subtotal it is given. So the real `transactions` hooks
 * run too, and the transaction row is what gets checked.
 */

let payload: Payload

beforeAll(async () => {
  payload = await getTestPayload()
})

/** Stand-in for the Stripe adapter. Charges exactly what the wrapper passes as `cart.subtotal`. */
const standInAdapter = () => {
  const created: number[] = []

  return {
    adapter: {
      confirmOrder: async () => ({}),
      endpoints: [],
      group: { name: 'stripe', type: 'group', fields: [] },
      initiatePayment: async ({ data, req, transactionsSlug }: any) => {
        const tag = uniqueTag()
        const transaction: any = await req.payload.create({
          collection: transactionsSlug,
          data: {
            amount: data.cart.subtotal,
            cart: data.cart.id,
            currency: 'USD',
            customerEmail: data.customerEmail,
            items: data.cart.items,
            paymentMethod: 'stripe',
            status: 'pending',
            stripe: { customerID: `cus_${tag}`, paymentIntentID: `pi_${tag}` },
          },
          overrideAccess: true,
          req,
        })
        created.push(transaction.id)

        return { clientSecret: 'secret', message: 'ok', paymentIntentID: `pi_${tag}` }
      },
      label: 'Stripe',
      name: 'stripe',
    } as any,
    created,
  }
}

const checkout = async (cart: TestCart, options: { discountCode?: unknown; staleSubtotal?: number } = {}) => {
  const { adapter, created } = standInAdapter()
  const wrapped = withCheckoutValidation(adapter)
  const req = await createLocalReq(
    { req: { data: options.discountCode === undefined ? {} : { discountCode: options.discountCode } } as never },
    payload,
  )
  const run = () =>
    wrapped.initiatePayment({
      currenciesConfig: {} as never,
      data: {
        cart: { id: cart.cartID, items: cart.items, subtotal: options.staleSubtotal ?? cart.subtotal } as never,
        currency: 'USD',
        customerEmail: `buyer-${uniqueTag()}@example.com`,
      },
      req,
      transactionsSlug: 'transactions',
    } as never) as Promise<any>

  return { created, run }
}

const transactionsOf = async (cartID: number) =>
  (await payload.find({ collection: 'transactions', depth: 0, overrideAccess: true, pagination: false, where: { cart: { equals: cartID } } }))
    .docs as any[]

/** What shipping should be, from the shipping settings that are really in the database. */
const expectedShipping = async (discountedSubtotal: number): Promise<number> => {
  const settings = await getShippingSettings(payload)
  const result = calculateShipping({ discountedSubtotal, settings })
  if (!result.ok) throw new Error('shipping settings in the test database are invalid')

  return result.shippingTotal
}

describe('a normal checkout', () => {
  it('charges the database total plus shipping, and saves the breakdown on the transaction', async () => {
    const item = await createCatalogItem(payload, { inventory: 10, price: 2000 })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 2, unitPrice: 2000, variantID: item.variantID }])

    const { created, run } = await checkout(cart)
    const response = await run()

    const shipping = await expectedShipping(4000)
    expect(response.pricing).toEqual({ discountCode: null, discountTotal: 0, shippingTotal: shipping, subtotal: 4000, total: 4000 + shipping })

    const [transaction] = await transactionsOf(cart.cartID)
    expect(created).toEqual([transaction.id])
    expect(transaction.amount).toBe(4000 + shipping)
    expect(transaction.subtotal).toBe(4000)
    expect(transaction.discountTotal).toBe(0)
    expect(transaction.shippingTotal).toBe(shipping)
    expect(transaction.status).toBe('pending')
  })

  it('never trusts the cart total: a stale or tampered subtotal is replaced by the database prices', async () => {
    const item = await createCatalogItem(payload, { inventory: 10, price: 2000 })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }])

    const { run } = await checkout(cart, { staleSubtotal: 100 })
    const response = await run()

    expect(response.pricing.subtotal).toBe(2000)
    expect((await transactionsOf(cart.cartID))[0].amount).toBe(2000 + (await expectedShipping(2000)))
  })

  it('charges the price that is in the database now, not the one the cart was built with', async () => {
    const item = await createCatalogItem(payload, { inventory: 10, price: 2000 })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }])
    await payload.db.updateOne({ collection: 'variants', data: { priceInUSD: 2600 } as never, id: item.variantID })

    const { run } = await checkout(cart)
    const response = await run()

    expect(response.pricing.subtotal).toBe(2600)
  })

  it('adds no shipping once the subtotal reaches the free-shipping threshold, and the transaction agrees', async () => {
    const { freeShippingThresholdCents } = await getShippingSettings(payload)
    const price = freeShippingThresholdCents + 100
    const item = await createCatalogItem(payload, { inventory: 10, price })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 1, unitPrice: price, variantID: item.variantID }])

    const { run } = await checkout(cart)
    const response = await run()

    expect(response.pricing.shippingTotal).toBe(0)
    expect((await transactionsOf(cart.cartID))[0].amount).toBe(price)
  })
})

describe('a checkout that must be blocked creates nothing', () => {
  // Blocked for any reason except stock: the wrapper throws (generic error, decision #34).
  const blocked = async (cart: TestCart, message: RegExp) => {
    const { created, run } = await checkout(cart)

    await expect(run()).rejects.toThrow(CheckoutValidationError)
    await expect(run()).rejects.toThrow(message)
    expect(created).toEqual([])
    expect(await transactionsOf(cart.cartID)).toHaveLength(0)
  }

  // Sold out or short on stock: the wrapper answers with the short lines (decision #50).
  const refusedForStock = async (
    cart: TestCart,
    item: Awaited<ReturnType<typeof createCatalogItem>>,
    expected: { available: number; requested: number },
  ) => {
    const { created, run } = await checkout(cart)
    const answer = (await run()) as { error?: string }

    expect(JSON.parse(answer.error ?? '{}').cause).toEqual({
      code: 'CartItemsUnavailable',
      items: [{ ...expected, product: item.productID, variant: item.variantID }],
    })
    expect(created).toEqual([])
    expect(await transactionsOf(cart.cartID)).toHaveLength(0)
  }

  it('a sold-out variant', async () => {
    const item = await createCatalogItem(payload, { inventory: 0, price: 2000 })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }])

    await refusedForStock(cart, item, { available: 0, requested: 1 })
  })

  it('more than the stock, even when it is split over several cart lines', async () => {
    const item = await createCatalogItem(payload, { inventory: 5, price: 2000 })
    const line = { productID: item.productID, quantity: 3, unitPrice: 2000, variantID: item.variantID }
    const cart = await createCart(payload, [line, line]) // 3 + 3 against a stock of 5

    await refusedForStock(cart, item, { available: 5, requested: 6 })
  })

  it('a variant that was unpublished', async () => {
    const item = await createCatalogItem(payload, { inventory: 10, price: 2000 })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 1, unitPrice: 2000, variantID: item.variantID }])
    await payload.db.updateOne({ collection: 'variants', data: { _status: 'draft' } as never, id: item.variantID })

    await blocked(cart, /./)
  })

  it('exactly the stock that is left is allowed', async () => {
    const item = await createCatalogItem(payload, { inventory: 3, price: 2000 })
    const cart = await createCart(payload, [{ productID: item.productID, quantity: 3, unitPrice: 2000, variantID: item.variantID }])

    const { run } = await checkout(cart)

    await expect(run()).resolves.toMatchObject({ pricing: { subtotal: 6000 } })
  })
})

describe('discount codes against real code records', () => {
  const makeCode = async (data: Record<string, unknown>) => {
    const code = `T${uniqueTag()}`.toUpperCase()
    const record: any = await payload.create({
      collection: 'discount-codes',
      data: { active: true, code, type: 'fixed', value: 500, ...data } as never,
      overrideAccess: true,
    })

    return { code, id: record.id as number }
  }

  const cartOf = async (price: number) => {
    const item = await createCatalogItem(payload, { inventory: 10, price })

    return createCart(payload, [{ productID: item.productID, quantity: 1, unitPrice: price, variantID: item.variantID }])
  }

  it('applies a valid code typed in lower case, and saves it on the transaction; the count is only raised at settlement', async () => {
    const { code, id } = await makeCode({})
    const cart = await cartOf(4000)

    const { run } = await checkout(cart, { discountCode: code.toLowerCase() })
    const response = await run()

    const shipping = await expectedShipping(4000 - 500)
    expect(response.pricing).toEqual({ discountCode: code, discountTotal: 500, shippingTotal: shipping, subtotal: 4000, total: 4000 - 500 + shipping })

    const [transaction] = await transactionsOf(cart.cartID)
    expect(transaction.discountCode).toBe(code)
    expect(transaction.discountTotal).toBe(500)
    expect(transaction.amount).toBe(4000 - 500 + shipping)

    const record: any = await payload.findByID({ collection: 'discount-codes', id, overrideAccess: true })
    expect(record.redemptions).toBe(0)
  })

  it('rejects an unknown, an inactive, an expired and a used-up code with the same answer, and creates nothing', async () => {
    const inactive = await makeCode({ active: false })
    const expired = await makeCode({ expiresAt: new Date(Date.now() - 60_000).toISOString() })
    const usedUp = await makeCode({ maxRedemptions: 1, redemptions: 0 })
    await payload.db.updateOne({ collection: 'discount-codes', data: { redemptions: 1 } as never, id: usedUp.id })

    for (const typed of [`NOPE${uniqueTag()}`, inactive.code, expired.code, usedUp.code]) {
      const cart = await cartOf(4000)
      const { created, run } = await checkout(cart, { discountCode: typed })
      const response = await run()

      expect(JSON.parse(response.error).cause.code).toBe('DiscountCodeRejected')
      expect(created).toEqual([])
      expect(await transactionsOf(cart.cartID)).toHaveLength(0)
    }
  })

  it('rejects a fixed code that would take the items to zero, but accepts it on a bigger cart', async () => {
    const { code } = await makeCode({ value: 3000 })

    const small = await cartOf(2000)
    const smallRun = await checkout(small, { discountCode: code })
    expect(JSON.parse((await smallRun.run()).error).cause.code).toBe('DiscountCodeRejected')

    const big = await cartOf(9000)
    const bigRun = await checkout(big, { discountCode: code })
    expect((await bigRun.run()).pricing.discountTotal).toBe(3000)
  })
})

describe('shipping settings in the database', () => {
  it('are readable and valid on this database (a checkout would be blocked otherwise)', async () => {
    const settings = await getShippingSettings(payload)

    expect(Number.isInteger(settings.flatShippingCents)).toBe(true)
    expect(Number.isInteger(settings.freeShippingThresholdCents)).toBe(true)
    expect(settings.freeShippingThresholdCents).toBeGreaterThanOrEqual(1)
  })
})