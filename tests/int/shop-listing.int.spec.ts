import { describe, expect, it } from 'vitest'

import {
  parseCategoryID,
  parseSort,
  shopHref,
  sortByCardPrice,
} from '../../src/utilities/shopListing'

describe('parseSort', () => {
  it('keeps the sorts the page offers', () => {
    expect(parseSort('-createdAt')).toBe('-createdAt')
    expect(parseSort('priceInUSD')).toBe('priceInUSD')
    expect(parseSort(['-priceInUSD', 'title'])).toBe('-priceInUSD')
  })

  it('ignores anything else', () => {
    expect(parseSort(undefined)).toBe('')
    expect(parseSort('_status')).toBe('')
    expect(parseSort('inventory')).toBe('')
  })
})

describe('parseCategoryID', () => {
  it('accepts a number only', () => {
    expect(parseCategoryID(' 12 ')).toBe('12')
    expect(parseCategoryID(['3', '4'])).toBe('3')
    for (const bad of [undefined, '', '0', '-1', '1.5', 'mugs', '1 or 1=1', '9999999999']) {
      expect(parseCategoryID(bad)).toBe('')
    }
  })
})

describe('shopHref', () => {
  it('leaves out empty values', () => {
    expect(shopHref({ category: '', q: '', sort: '' })).toBe('/shop')
    expect(shopHref({ category: '2', sort: 'priceInUSD' })).toBe('/shop?category=2&sort=priceInUSD')
  })

  it('encodes the search text', () => {
    expect(shopHref({ q: 'a&sort=x #1' })).toBe('/shop?q=a%26sort%3Dx+%231')
  })
})

describe('sortByCardPrice', () => {
  const variant = (priceInUSD: number) => ({ inventory: 5, priceInUSD })
  const products = [
    { id: 'plain', priceInUSD: 3000 },
    { id: 'none' },
    {
      id: 'variants',
      enableVariants: true,
      priceInUSD: 9999,
      variants: { docs: [variant(4000), variant(2000)] },
    },
    { id: 'dear', priceInUSD: 5000 },
  ]
  const ids = (list: { id: string }[]) => list.map((p) => p.id)

  it('uses the cheapest variant and puts unpriced products last', () => {
    expect(ids(sortByCardPrice(products, 'priceInUSD'))).toEqual([
      'variants',
      'plain',
      'dear',
      'none',
    ])
    expect(ids(sortByCardPrice(products, '-priceInUSD'))).toEqual([
      'dear',
      'plain',
      'variants',
      'none',
    ])
  })

  it('leaves the other sorts to the database and does not change the input', () => {
    expect(sortByCardPrice(products, '')).toBe(products)
    sortByCardPrice(products, 'priceInUSD')
    expect(ids(products)).toEqual(['plain', 'none', 'variants', 'dear'])
  })
})