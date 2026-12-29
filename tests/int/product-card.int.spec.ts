import { describe, expect, it } from 'vitest'

import { productCardInfo } from '@/utilities/productCard'

const withVariants = (...docs: unknown[]) => ({ enableVariants: true, variants: { docs } })

describe('productCardInfo', () => {
  it('shows the price of a product without variants and no badge when well stocked', () => {
    expect(productCardInfo({ inventory: 10, priceInUSD: 1800 })).toEqual({
      badge: null,
      from: false,
      price: 1800,
    })
  })

  it('says sold out at zero and "only N left" up to 3', () => {
    expect(productCardInfo({ inventory: 0 }).badge).toEqual({ kind: 'sold_out' })
    expect(productCardInfo({ inventory: 3 }).badge).toEqual({ kind: 'low', left: 3 })
    expect(productCardInfo({ inventory: 4 }).badge).toBeNull()
  })

  it('adds up variant stock and ignores negative (oversold) numbers', () => {
    const product = withVariants({ inventory: -1 }, { inventory: 2 })
    expect(productCardInfo(product).badge).toEqual({ kind: 'low', left: 2 })
  })

  it('is not sold out while one variant still has stock', () => {
    expect(productCardInfo(withVariants({ inventory: 0 }, { inventory: 9 })).badge).toBeNull()
  })

  it('uses the lowest variant price and says "From" only when prices differ', () => {
    const mixed = productCardInfo(withVariants({ priceInUSD: 7200 }, { priceInUSD: 4800 }))
    expect(mixed).toMatchObject({ from: true, price: 4800 })
    const same = productCardInfo(withVariants({ priceInUSD: 2400 }, { priceInUSD: 2400 }))
    expect(same).toMatchObject({ from: false, price: 2400 })
  })

  it('claims nothing about stock it does not know', () => {
    expect(productCardInfo({}).badge).toBeNull()
    expect(productCardInfo({ enableVariants: true, inventory: 0 }).badge).toBeNull()
    expect(productCardInfo(withVariants({ inventory: null })).badge).toBeNull()
  })
})