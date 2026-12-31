import { FINISHES } from '@/seed/catalog/catalog'
import { GLAZE_COLORS } from '@/utilities/glazeColors'
import {
  availability,
  galleryFor,
  optionGroups,
  quantityInCart,
  selectVariant,
} from '@/utilities/productPage'
import { describe, expect, it } from 'vitest'

const option = (id: number, value: string, type = 1) => ({ id, label: value, value, variantType: type })
const oat = option(1, 'oat')
const charcoal = option(2, 'charcoal')
const sage = option(3, 'sage')
// The type also has an option no variant of this product uses.
const finish = { id: 1, label: 'Finish', options: { docs: [oat, charcoal, sage, option(4, 'cobalt')] } }

const variants = [
  { id: 13, inventory: 0, options: [sage], priceInUSD: 2400 },
  { id: 11, inventory: 14, options: [oat], priceInUSD: 2400 },
  { id: 12, inventory: 2, options: [charcoal], priceInUSD: 2400 },
]

describe('selectVariant', () => {
  it('takes the variant named in the URL, even when it is sold out', () => {
    expect(selectVariant(variants, '13')?.id).toBe(13)
  })

  it('otherwise matches the first picture if that is in stock', () => {
    expect(selectVariant(variants, null, [{ variantOption: charcoal }])?.id).toBe(12)
    expect(selectVariant(variants, null, [{ variantOption: sage }])?.id).toBe(11)
  })

  it('ignores a variant of another product and copes with none', () => {
    expect(selectVariant(variants, '999')?.id).toBe(11)
    expect(selectVariant([], null)).toBeUndefined()
  })
})

describe('optionGroups', () => {
  it('lists only options this product has, in the order of the variant type', () => {
    const [group] = optionGroups([finish], variants, variants[1])

    expect(group?.choices.map((c) => c.value)).toEqual(['oat', 'charcoal', 'sage'])
    expect(group?.choices.map((c) => c.selected)).toEqual([true, false, false])
    expect(group?.choices.map((c) => c.soldOut)).toEqual([false, false, true])
  })

  it('keeps the other choice when there are two variant types', () => {
    const small = option(5, 'small', 2)
    const large = option(6, 'large', 2)
    const two = [
      { id: 1, inventory: 1, options: [oat, small] },
      { id: 2, inventory: 1, options: [oat, large] },
      { id: 3, inventory: 1, options: [sage, small] },
      { id: 4, inventory: 1, options: [sage, large] },
    ]
    const groups = optionGroups([finish, { id: 2, label: 'Size' }], two, two[1])

    expect(groups[0]?.choices.find((c) => c.value === 'sage')?.variantID).toBe(4)
    expect(groups[1]?.choices.find((c) => c.value === 'small')?.variantID).toBe(1)
  })
})

describe('galleryFor', () => {
  const gallery = [
    { name: 'oat', variantOption: oat },
    { name: 'sage', variantOption: sage },
    { name: 'shared' },
  ]

  it('shows the pictures of the variant and the ones linked to nothing', () => {
    expect(galleryFor(gallery, variants[1]).map((g) => g.name)).toEqual(['oat', 'shared'])
  })

  it('shows everything rather than nothing', () => {
    expect(galleryFor(gallery.slice(0, 2), variants[2])).toHaveLength(2)
  })
})

describe('availability', () => {
  it('describes stock and what can still be added', () => {
    expect(availability(0, 0)).toEqual({ canAdd: 0, message: 'Sold out', tone: 'out' })
    expect(availability(14, 2)).toEqual({ canAdd: 12, message: 'In stock', tone: 'ok' })
    expect(availability(3, 1).message).toBe('In stock, only 3 left')
    expect(availability(2, 2).canAdd).toBe(0)
    expect(availability(2, 5).canAdd).toBe(0)
    expect(availability(null, 4)).toEqual({ canAdd: null, message: null, tone: 'ok' })
  })
})

describe('quantityInCart', () => {
  it('counts only the same product and variant', () => {
    const items = [
      { product: { id: 1 }, quantity: 2, variant: { id: 11 } },
      { product: 1, quantity: 3, variant: 12 },
      { product: 2, quantity: 4 },
    ]

    expect(quantityInCart(items, 1, 11)).toBe(2)
    expect(quantityInCart(items, 2, undefined)).toBe(4)
    expect(quantityInCart(undefined, 1, 11)).toBe(0)
  })
})

describe('glaze swatches', () => {
  it('match the seeded finishes', () => {
    expect(GLAZE_COLORS).toEqual(
      Object.fromEntries(Object.entries(FINISHES).map(([key, f]) => [key, f.glaze])),
    )
  })
})