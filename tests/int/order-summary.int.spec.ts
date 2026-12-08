import { describe, expect, it } from 'vitest'

import { buildOrderSummary, readOrderBreakdown } from '@/pricing/orderSummary'

const order = (extra: Record<string, unknown> = {}) =>
  ({
    amount: 2599,
    discountCode: 'SAVE5',
    discountTotal: 500,
    items: [
      {
        id: 'a1',
        product: { id: 1, slug: 'mug', title: 'Live mug title' },
        productTitle: 'Stoneware mug',
        quantity: 2,
        sku: 'MUG-L',
        unitPrice: 1250,
        variant: { id: 7, options: [{ id: 3, label: 'Large' }] },
        variantTitle: 'Large (snapshot)',
      },
    ],
    shippingTotal: 599,
    subtotal: 2500,
    ...extra,
  }) as never

describe('buildOrderSummary lines', () => {
  it('uses the snapshot, not the live product', () => {
    const [line] = buildOrderSummary(order()).lines

    expect(line).toMatchObject({
      key: 'a1',
      lineTotal: 2500,
      quantity: 2,
      sku: 'MUG-L',
      title: 'Stoneware mug',
      unitPrice: 1250,
      variantTitle: 'Large (snapshot)',
    })
  })

  it('still shows a line when the product was deleted', () => {
    const [line] = buildOrderSummary(
      order({ items: [{ product: 1, productTitle: 'Gone', quantity: 1, unitPrice: 900 }] }),
    ).lines

    expect(line).toMatchObject({ lineTotal: 900, product: null, title: 'Gone' })
  })

  it('gives an old line no price and falls back to live names', () => {
    const [line] = buildOrderSummary(
      order({
        items: [
          {
            product: { id: 1, slug: 'mug', title: 'Live mug title' },
            quantity: 3,
            variant: { id: 7, options: [{ id: 3, label: 'Large' }, { id: 4, label: 'Blue' }] },
          },
        ],
      }),
    ).lines

    expect(line).toMatchObject({
      lineTotal: null,
      title: 'Live mug title',
      unitPrice: null,
      variantTitle: 'Large, Blue',
    })
  })

  it('has no title when nothing is known about the item', () => {
    const [line] = buildOrderSummary(order({ items: [{ product: 99, quantity: 1 }] })).lines

    expect(line?.title).toBeNull()
  })

  it('rejects bad prices and quantities instead of guessing', () => {
    const [line] = buildOrderSummary(
      order({ items: [{ productTitle: 'X', quantity: 0, unitPrice: -5 }] }),
    ).lines

    expect(line).toMatchObject({ lineTotal: null, quantity: null, unitPrice: null })
  })

  it('survives junk input', () => {
    expect(buildOrderSummary({} as never).lines).toEqual([])
    expect(buildOrderSummary(order({ items: [null, 'x', 5] })).lines).toHaveLength(3)
    expect(buildOrderSummary(null as never).lines).toEqual([])
  })

  it('falls back to an index key when the line has no id', () => {
    const lines = buildOrderSummary(order({ items: [{ productTitle: 'A' }, { productTitle: 'B' }] })).lines

    expect(lines.map((l) => l.key)).toEqual(['line-0', 'line-1'])
  })
})

describe('readOrderBreakdown', () => {
  it('returns the breakdown when it adds up', () => {
    expect(readOrderBreakdown(order())).toEqual({
      discountCode: 'SAVE5',
      discountTotal: 500,
      shippingTotal: 599,
      subtotal: 2500,
      total: 2599,
    })
  })

  it('treats a blank code as no code', () => {
    expect(readOrderBreakdown(order({ discountCode: '  ' }))?.discountCode).toBeNull()
  })

  it('is null for an old order without a breakdown', () => {
    expect(readOrderBreakdown(order({ discountTotal: null, shippingTotal: null, subtotal: null }))).toBeNull()
  })

  it('is null when it does not add up to the amount', () => {
    expect(readOrderBreakdown(order({ amount: 2600 }))).toBeNull()
  })

  it('is null when the discount is larger than the subtotal', () => {
    expect(readOrderBreakdown(order({ discountTotal: 3000, amount: 99 }))).toBeNull()
  })

  it('is null for fractions, negatives and non-numbers', () => {
    expect(readOrderBreakdown(order({ shippingTotal: 599.5 }))).toBeNull()
    expect(readOrderBreakdown(order({ subtotal: -1 }))).toBeNull()
    expect(readOrderBreakdown(order({ subtotal: '2500' }))).toBeNull()
    expect(readOrderBreakdown(undefined)).toBeNull()
  })

  it('accepts free shipping and no discount', () => {
    expect(
      readOrderBreakdown(order({ amount: 2500, discountCode: null, discountTotal: 0, shippingTotal: 0 })),
    ).toMatchObject({ discountCode: null, shippingTotal: 0, total: 2500 })
  })
})