import { describe, it, expect, vi } from 'vitest'

import { appendAttentionReason } from '@/collections/Orders/attentionReason'
import { copyPricingToOrder } from '@/collections/Orders/copyPricingToOrder'
import { flagOrderTotalMismatch } from '@/collections/Orders/flagOrderTotalMismatch'
import { snapshotOrderItems } from '@/collections/Orders/snapshotOrderItems'
import { checkOrderTotals } from '@/pricing/checkOrderTotals'

/** A consistent order: 2 x $10.00 + 1 x $15.00 = $35.00, minus $5.00 discount, plus $5.99 shipping. */
const goodOrder = (overrides: Record<string, unknown> = {}) => ({
  amount: 3599,
  discountTotal: 500,
  items: [
    { product: 1, quantity: 2, unitPrice: 1000, variant: 10 },
    { product: 2, quantity: 1, unitPrice: 1500 },
  ],
  shippingTotal: 599,
  subtotal: 3500,
  ...overrides,
})

const reasonsOf = (order: unknown): string[] => {
  const result = checkOrderTotals(order)
  if (result.status !== 'mismatch') throw new Error(`expected a mismatch, got ${result.status}`)
  return result.reasons
}

describe('checkOrderTotals: ok and skipped', () => {
  it('is ok when the lines add up to the subtotal and the breakdown adds up to the amount', () => {
    expect(checkOrderTotals(goodOrder())).toEqual({ status: 'ok' })
  })

  it('multiplies each line by its quantity', () => {
    expect(
      checkOrderTotals({
        amount: 3000,
        discountTotal: 0,
        items: [{ quantity: 3, unitPrice: 1000 }],
        shippingTotal: 0,
        subtotal: 3000,
      }),
    ).toEqual({ status: 'ok' })
  })

  it('is ok with no discount and free shipping', () => {
    expect(
      checkOrderTotals(
        goodOrder({ amount: 3500, discountTotal: 0, shippingTotal: 0 }),
      ),
    ).toEqual({ status: 'ok' })
  })

  it('skips an order with no breakdown (old orders, or a transaction without one)', () => {
    expect(checkOrderTotals({ amount: 3599, items: [{ quantity: 1, unitPrice: 1 }] })).toEqual({ status: 'skipped' })
    expect(checkOrderTotals(goodOrder({ subtotal: undefined }))).toEqual({ status: 'skipped' })
    expect(checkOrderTotals(goodOrder({ subtotal: null }))).toEqual({ status: 'skipped' })
  })

  it('skips input that is not an object', () => {
    for (const value of [undefined, null, 'order', 42, [], true]) {
      expect(checkOrderTotals(value)).toEqual({ status: 'skipped' })
    }
  })
})

describe('checkOrderTotals: item lines against the subtotal', () => {
  it('flags a price that changed between checkout and settlement', () => {
    // Customer was charged for a $20.00 item, the snapshot read at settlement says $25.00.
    const reasons = reasonsOf({
      amount: 2599,
      discountTotal: 0,
      items: [{ product: 1, quantity: 1, unitPrice: 2500 }],
      shippingTotal: 599,
      subtotal: 2000,
    })

    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toContain('$25.00')
    expect(reasons[0]).toContain('$20.00')
    expect(reasons[0]).toContain('item lines')
  })

  it('flags a difference of a single cent', () => {
    expect(reasonsOf(goodOrder({ subtotal: 3501, amount: 3600 }))).toHaveLength(1)
    expect(reasonsOf(goodOrder({ subtotal: 3499, amount: 3598 }))).toHaveLength(1)
  })

  it('catches a quantity that was ignored (lines must be unit price x quantity)', () => {
    const reasons = reasonsOf({
      amount: 1000,
      discountTotal: 0,
      items: [{ quantity: 2, unitPrice: 1000 }],
      shippingTotal: 0,
      subtotal: 1000,
    })

    expect(reasons[0]).toContain('$20.00')
  })

  it('flags an order with a breakdown but no item lines', () => {
    expect(reasonsOf(goodOrder({ items: [] }))[0]).toContain('$0.00')
    expect(reasonsOf(goodOrder({ items: undefined }))[0]).toContain('$0.00')
    expect(reasonsOf(goodOrder({ items: 'nope' }))[0]).toContain('$0.00')
  })

  it('reports a line without a saved price instead of guessing', () => {
    const reasons = reasonsOf(
      goodOrder({
        items: [
          { product: 1, quantity: 2, unitPrice: 1000 },
          { product: 2, quantity: 1 },
        ],
      }),
    )

    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toContain('Item line 2')
    expect(reasons[0]).toContain('no saved price')
  })

  it('does not also report a sum mismatch when a line could not be checked', () => {
    const reasons = reasonsOf(goodOrder({ items: [{ product: 1, quantity: 1 }] }))

    expect(reasons).toHaveLength(1)
    expect(reasons[0]).not.toContain('add up to')
  })

  it('reports every line that could not be checked', () => {
    const reasons = reasonsOf(goodOrder({ items: [{ quantity: 1 }, null, { quantity: 1 }] }))

    expect(reasons).toHaveLength(3)
    expect(reasons[0]).toContain('Item line 1')
    expect(reasons[1]).toContain('Item line 2')
    expect(reasons[2]).toContain('Item line 3')
  })

  it('treats a bad quantity as unverifiable', () => {
    for (const quantity of [0, -1, 1.5, '2', null, undefined, Number.NaN]) {
      const reasons = reasonsOf(goodOrder({ items: [{ quantity, unitPrice: 3500 }] }))
      expect(reasons[0]).toContain('invalid quantity')
    }
  })

  it('treats a bad unit price as unverifiable', () => {
    for (const unitPrice of [-1, 10.5, '1000', null, undefined, Number.NaN, Number.POSITIVE_INFINITY]) {
      const reasons = reasonsOf(goodOrder({ items: [{ quantity: 1, unitPrice }] }))
      expect(reasons[0]).toContain('no saved price')
    }
  })

  it('does not accept a free item as unchecked: a price of 0 is a valid snapshot', () => {
    expect(
      checkOrderTotals({
        amount: 1000,
        discountTotal: 0,
        items: [
          { quantity: 1, unitPrice: 1000 },
          { quantity: 5, unitPrice: 0 },
        ],
        shippingTotal: 0,
        subtotal: 1000,
      }),
    ).toEqual({ status: 'ok' })
  })

  it('refuses a sum too large to be exact', () => {
    const reasons = reasonsOf({
      amount: 1,
      discountTotal: 0,
      items: [{ quantity: 2, unitPrice: Number.MAX_SAFE_INTEGER }],
      shippingTotal: 0,
      subtotal: 1,
    })

    expect(reasons.some((r) => r.includes('too large'))).toBe(true)
  })
})

describe('checkOrderTotals: breakdown against the amount charged', () => {
  it('flags an amount that is not subtotal - discount + shipping', () => {
    const reasons = reasonsOf(goodOrder({ amount: 3600 }))

    expect(reasons).toHaveLength(1)
    expect(reasons[0]).toContain('$36.00')
    expect(reasons[0]).toContain('$35.00')
    expect(reasons[0]).toContain('$5.00')
    expect(reasons[0]).toContain('$5.99')
  })

  it('flags a discount larger than the subtotal', () => {
    const reasons = reasonsOf(goodOrder({ discountTotal: 4000, amount: 1000 }))

    expect(reasons.some((r) => r.includes('larger than the subtotal'))).toBe(true)
  })

  it('reports both problems together', () => {
    const reasons = reasonsOf(goodOrder({ amount: 3000, subtotal: 3400 }))

    expect(reasons).toHaveLength(2)
  })

  it('a present but invalid breakdown is flagged, not skipped', () => {
    for (const patch of [
      { subtotal: '3500' },
      { subtotal: -1 },
      { subtotal: 3500.5 },
      { discountTotal: undefined },
      { discountTotal: -500 },
      { shippingTotal: null },
      { shippingTotal: 5.99 },
      { amount: undefined },
      { amount: '3599' },
    ]) {
      const reasons = reasonsOf(goodOrder(patch))
      expect(reasons).toHaveLength(1)
      expect(reasons[0]).toContain('missing or invalid amount')
    }
  })
})

describe('checkOrderTotals: purity', () => {
  it('never changes its input', () => {
    const order = goodOrder({ amount: 1 })
    const before = JSON.stringify(order)

    checkOrderTotals(order)

    expect(JSON.stringify(order)).toBe(before)
  })

  it('gives the same answer every time', () => {
    const order = goodOrder({ subtotal: 9999, amount: 10198 })

    expect(checkOrderTotals(order)).toEqual(checkOrderTotals(order))
  })
})

describe('appendAttentionReason', () => {
  it('starts a reason when there is none', () => {
    expect(appendAttentionReason(undefined, ['A'])).toBe('A')
    expect(appendAttentionReason(null, ['A', 'B'])).toBe('A\nB')
    expect(appendAttentionReason('', ['A'])).toBe('A')
  })

  it('keeps what is already there and adds after it', () => {
    expect(appendAttentionReason('First', ['Second'])).toBe('First\nSecond')
  })

  it('does not add a line that is already present', () => {
    expect(appendAttentionReason('First\nSecond', ['Second'])).toBe('First\nSecond')
    expect(appendAttentionReason(undefined, ['A', 'A'])).toBe('A')
  })

  it('splits multi-line text and ignores blank lines and padding', () => {
    expect(appendAttentionReason('  First  \r\n\r\n', ['  Second\nThird ', '   '])).toBe('First\nSecond\nThird')
  })

  it('ignores a stored value that is not text', () => {
    for (const value of [42, {}, [], true]) {
      expect(appendAttentionReason(value, ['A'])).toBe('A')
    }
  })

  it('returns the existing text when there is nothing to add', () => {
    expect(appendAttentionReason('First', [])).toBe('First')
    expect(appendAttentionReason(undefined, [])).toBe('')
  })
})

const makeReq = (options: { warnThrows?: boolean; errorThrows?: boolean } = {}) => {
  const logger = {
    error: vi.fn(() => {
      if (options.errorThrows) throw new Error('logger broke')
    }),
    warn: vi.fn(() => {
      if (options.warnThrows) throw new Error('logger broke')
    }),
  }
  const payload = {
    db: { findOne: vi.fn(), updateOne: vi.fn() },
    find: vi.fn(),
    findByID: vi.fn(),
    logger,
    update: vi.fn(),
  }

  return { logger, payload, req: { payload } }
}

const run = (args: Record<string, unknown>) => flagOrderTotalMismatch(args as never) as Promise<any>

describe('flagOrderTotalMismatch (orders beforeChange hook)', () => {
  const mismatched = () => goodOrder({ subtotal: 3400, amount: 3499 })

  it('flags a mismatched order and says why, in the same write that creates it', async () => {
    const { req, logger } = makeReq()
    const data = mismatched()

    const result = await run({ data, operation: 'create', req })

    expect(result.needsAttention).toBe(true)
    expect(result.attentionReason).toContain('$35.00')
    expect(result.attentionReason).toContain('$34.00')
    expect(logger.warn).toHaveBeenCalledTimes(1)
  })

  it('only adds the two attention fields: amount, items, breakdown and the rest stay as they were', async () => {
    const { req } = makeReq()
    const data = { ...mismatched(), currency: 'usd', customerEmail: 'a@b.co', status: 'processing' }

    const result = await run({ data, operation: 'create', req })

    expect(Object.keys(result).sort()).toEqual([...Object.keys(data), 'attentionReason', 'needsAttention'].sort())
    for (const key of Object.keys(data)) {
      expect(result[key]).toEqual((data as any)[key])
    }
  })

  it('does not change the object it was given', async () => {
    const { req } = makeReq()
    const data = mismatched()
    const before = JSON.stringify(data)

    await run({ data, operation: 'create', req })

    expect(JSON.stringify(data)).toBe(before)
  })

  it('leaves a consistent order untouched (same object, nothing logged)', async () => {
    const { req, logger } = makeReq()
    const data = goodOrder()

    expect(await run({ data, operation: 'create', req })).toBe(data)
    expect(logger.warn).not.toHaveBeenCalled()
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('leaves an order with no breakdown untouched (old orders are never flagged)', async () => {
    const { req, logger } = makeReq()
    const data = { amount: 1234, items: [{ product: 1, quantity: 1 }] }

    expect(await run({ data, operation: 'create', req })).toBe(data)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('does nothing on update, even when the order is inconsistent', async () => {
    const { req, logger } = makeReq()
    const data = mismatched()

    expect(await run({ data, operation: 'update', req })).toBe(data)
    expect(logger.warn).not.toHaveBeenCalled()
  })

  it('keeps a reason that is already on the order and adds to it', async () => {
    const { req } = makeReq()
    const data = { ...mismatched(), attentionReason: 'Set by hand', needsAttention: true }

    const result = await run({ data, operation: 'create', req })
    const lines = result.attentionReason.split('\n')

    expect(lines[0]).toBe('Set by hand')
    expect(lines.length).toBeGreaterThan(1)
    expect(result.needsAttention).toBe(true)
  })

  it('does no database work at all', async () => {
    const { req, payload } = makeReq()

    await run({ data: mismatched(), operation: 'create', req })
    await run({ data: goodOrder(), operation: 'create', req })

    expect(payload.find).not.toHaveBeenCalled()
    expect(payload.findByID).not.toHaveBeenCalled()
    expect(payload.update).not.toHaveBeenCalled()
    expect(payload.db.findOne).not.toHaveBeenCalled()
    expect(payload.db.updateOne).not.toHaveBeenCalled()
  })

  it('never throws on odd data, and saves the order as it came', async () => {
    const { req, logger } = makeReq()

    for (const data of [undefined, null, 'x', 7, []]) {
      await expect(run({ data, operation: 'create', req })).resolves.toBe(data)
    }
    expect(logger.error).not.toHaveBeenCalled()
  })

  it('never throws when reading the order blows up: logs an error and returns the data', async () => {
    const { req, logger } = makeReq()
    const data = {
      get subtotal(): number {
        throw new Error('boom')
      },
    }

    await expect(run({ data, operation: 'create', req })).resolves.toBe(data)
    expect(logger.error).toHaveBeenCalledTimes(1)
  })

  it('still flags the order when the logger throws', async () => {
    const { req } = makeReq({ warnThrows: true })

    const result = await run({ data: mismatched(), operation: 'create', req })

    expect(result.needsAttention).toBe(true)
  })

  it('still returns the data when even the error logger throws', async () => {
    const { req } = makeReq({ errorThrows: true })
    const data = {
      get subtotal(): number {
        throw new Error('boom')
      },
    }

    await expect(run({ data, operation: 'create', req })).resolves.toBe(data)
  })
})

describe('the three order hooks together (snapshot, then breakdown, then totals check)', () => {
  /** Current database prices at settlement time, and the breakdown the transaction saved at checkout. */
  const makeChain = ({
    transaction,
    variantPrice,
  }: {
    transaction: Record<string, unknown>
    variantPrice: number
  }) => {
    const findByID = vi.fn(async ({ collection, id }: { collection: string; id: number | string }) => {
      if (collection === 'transactions') return { id, ...transaction }
      if (collection === 'variants') return { id, priceInUSD: variantPrice, sku: 'MUG-BLU', title: 'Blue' }
      if (collection === 'products') return { id, title: 'Mug' }
      throw new Error(`unexpected read of ${collection}`)
    })
    const logger = { error: vi.fn(), warn: vi.fn() }
    const req = { payload: { findByID, logger } }

    const runAll = async (data: Record<string, unknown>) => {
      let current: any = data
      for (const hook of [snapshotOrderItems, copyPricingToOrder, flagOrderTotalMismatch]) {
        current = (await (hook as any)({ data: current, operation: 'create', req })) ?? current
      }
      return current
    }

    return { logger, runAll }
  }

  const orderData = (quantity: number, amount: number) => ({
    amount,
    currency: 'USD',
    items: [{ product: 1, quantity, variant: 10 }],
    transactions: [55],
  })

  it('a normal order (price unchanged) is not flagged', async () => {
    // 2 x $20.00 = $40.00 subtotal, $5.99 shipping.
    const { runAll } = makeChain({
      transaction: { amount: 4599, discountTotal: 0, shippingTotal: 599, subtotal: 4000 },
      variantPrice: 2000,
    })

    const result = await runAll(orderData(2, 4599))

    expect(result.subtotal).toBe(4000)
    expect(result.items[0].unitPrice).toBe(2000)
    expect(result.needsAttention).toBeUndefined()
    expect(result.attentionReason).toBeUndefined()
  })

  it('a price raised after checkout started is flagged (decision #33), amount untouched', async () => {
    // Customer was charged for $20.00 x 2, but the variant now costs $25.00.
    const { runAll } = makeChain({
      transaction: { amount: 4599, discountTotal: 0, shippingTotal: 599, subtotal: 4000 },
      variantPrice: 2500,
    })

    const result = await runAll(orderData(2, 4599))

    expect(result.needsAttention).toBe(true)
    expect(result.attentionReason).toContain('$50.00')
    expect(result.attentionReason).toContain('$40.00')
    expect(result.amount).toBe(4599)
    expect(result.items[0].unitPrice).toBe(2500)
  })

  it('a discounted order that adds up is not flagged', async () => {
    // 1 x $20.00, code takes $5.00 off, $5.99 shipping.
    const { runAll } = makeChain({
      transaction: {
        amount: 2099,
        discountCode: 'SUMMER',
        discountTotal: 500,
        shippingTotal: 599,
        subtotal: 2000,
      },
      variantPrice: 2000,
    })

    const result = await runAll(orderData(1, 2099))

    expect(result.discountCode).toBe('SUMMER')
    expect(result.needsAttention).toBeUndefined()
  })

  it('an order whose transaction has no breakdown is not flagged', async () => {
    const { runAll } = makeChain({ transaction: { amount: 2599 }, variantPrice: 9999 })

    const result = await runAll(orderData(1, 2599))

    expect(result.subtotal).toBeUndefined()
    expect(result.needsAttention).toBeUndefined()
  })
})
