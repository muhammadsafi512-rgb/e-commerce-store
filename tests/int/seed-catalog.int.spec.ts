import { describe, expect, it, vi } from 'vitest'

import {
  CATALOG,
  CATEGORIES,
  fromPrice,
  skuFor,
  validateCatalog,
  variantsOf,
  type CatalogProduct,
} from '@/seed/catalog/catalog'
import { seedCatalog, type SeedDb } from '@/seed/catalog/seedCatalog'

type Doc = { id: number } & Record<string, unknown>

/** An in-memory stand-in for the two Payload calls the seed uses, with the unique rules that matter. */
const makeDb = () => {
  const store: Record<string, Doc[]> = {}
  let next = 1
  const calls = { create: 0, find: 0 }

  const matches = (doc: Doc, where: Record<string, unknown>): boolean => {
    if (Array.isArray(where.and)) return where.and.every((w) => matches(doc, w as Record<string, unknown>))

    return Object.entries(where).every(([field, cond]) => (cond as { equals: unknown }).equals === doc[field])
  }

  const db: SeedDb = {
    create: vi.fn(async ({ collection, data, file }) => {
      calls.create += 1

      const rows = (store[collection] ??= [])
      const doc: Doc = { ...data, id: next++ } as Doc

      if (file) doc.filename = file.name

      for (const unique of ['slug', 'sku', 'filename']) {
        if (doc[unique] !== undefined && rows.some((r) => r[unique] === doc[unique])) {
          throw new Error(`duplicate ${unique} in ${collection}`)
        }
      }

      rows.push(doc)

      return doc
    }),
    find: vi.fn(async ({ collection, where }) => {
      calls.find += 1

      // A real database rejects a placeholder id (a dry run must never send one).
      if (JSON.stringify(where).includes('dry-run-')) throw new Error('placeholder id sent to the database')

      return { docs: (store[collection] ?? []).filter((doc) => matches(doc, where)).slice(0, 1) }
    }),
  }

  return { calls, db, store }
}

const fakePng = () => Buffer.from('png')
const run = (db: SeedDb, extra: Partial<Parameters<typeof seedCatalog>[0]> = {}) =>
  seedCatalog({ db, render: fakePng, ...extra })

const variantCount = CATALOG.reduce((n, p) => n + variantsOf(p).length, 0)
const pictureCount = CATALOG.reduce(
  (n, p) => n + (p.kind === 'finishes' ? p.finishes.length : p.kind === 'sizes' ? p.sizes.length : 1),
  0,
)

describe('the catalog data', () => {
  it('has no mistakes and at least 12 products', () => {
    expect(validateCatalog()).toEqual([])
    expect(CATALOG.length).toBeGreaterThanOrEqual(12)
  })

  it('uses every category and every product points at a real one', () => {
    const used = new Set(CATALOG.map((p) => p.category))

    expect([...used].sort()).toEqual(Object.keys(CATEGORIES).sort())
  })

  it('has a sold-out variant, a low-stock variant and a product over the free-shipping threshold', () => {
    const stocks = CATALOG.flatMap((p) => variantsOf(p).map((v) => v.stock))

    expect(stocks).toContain(0)
    expect(stocks.some((s) => s > 0 && s <= 2)).toBe(true)
    expect(CATALOG.some((p) => fromPrice(p) > 7500)).toBe(true)
  })

  it('builds uppercase SKUs without odd characters', () => {
    expect(skuFor('mug', 'oat')).toBe('CW-MUG-OAT')
    expect(skuFor('a b', 'x_y')).toBe('CW-AB-XY')
  })

  it('reports mistakes it should catch', () => {
    const first = CATALOG[0] as CatalogProduct
    const second = CATALOG[1] as CatalogProduct

    expect(validateCatalog([first, { ...second, slug: first.slug }])).toEqual(
      expect.arrayContaining(['"stoneware-mug": duplicate slug']),
    )
    expect(validateCatalog([{ ...first, priceCents: 12.5 } as CatalogProduct]).join()).toContain('whole cents')
    expect(validateCatalog([{ ...second, stock: -1 } as CatalogProduct]).join()).toContain('stock')
    expect(validateCatalog([{ ...first, slug: 'Bad Slug' }]).join()).toContain('bad slug')
  })
})

describe('seedCatalog on an empty database', () => {
  it('creates everything the catalog lists', async () => {
    const { db, store } = makeDb()
    const summary = await run(db)

    expect(summary.categories).toEqual({ created: 5, existing: 0 })
    expect(summary.variantTypes).toEqual({ created: 2, existing: 0 })
    expect(summary.variantOptions).toEqual({ created: 9, existing: 0 })
    expect(summary.products).toEqual({ created: CATALOG.length, existing: 0 })
    expect(summary.variants).toEqual({ created: variantCount, existing: 0 })
    expect(summary.media).toEqual({ created: pictureCount, existing: 0 })
    expect(store.products).toHaveLength(CATALOG.length)
    expect(store.variants).toHaveLength(variantCount)
  })

  it('writes published products with prices in cents, stock and a picture each', async () => {
    const { db, store } = makeDb()

    await run(db)

    const mediaIds = new Set((store.media ?? []).map((m) => m.id))

    for (const product of CATALOG) {
      const doc = store.products?.find((p) => p.slug === product.slug) as Doc

      expect(doc._status).toBe('published')
      expect(Number.isInteger(doc.priceInUSD)).toBe(true)
      expect(doc.priceInUSD).toBe(fromPrice(product))
      expect((doc.gallery as unknown[]).length).toBeGreaterThanOrEqual(1)

      for (const row of doc.gallery as Array<{ image: number }>) expect(mediaIds.has(row.image)).toBe(true)

      expect(mediaIds.has((doc.meta as { image: number }).image)).toBe(true)

      if (product.kind === 'plain') {
        expect(doc.enableVariants).toBe(false)
        expect(doc.inventory).toBe(product.stock)
        expect(doc.variantTypes).toBeUndefined()
      } else {
        expect(doc.enableVariants).toBe(true)
        expect(doc.variantTypes).toHaveLength(1)
        expect((doc.gallery as Array<{ variantOption?: number }>).every((g) => g.variantOption !== undefined)).toBe(true)
      }
    }
  })

  it('writes each variant with its product, one option, SKU, price and stock', async () => {
    const { db, store } = makeDb()

    await run(db)

    const sold = store.variants?.find((v) => v.sku === 'CW-MUG-SAGE') as Doc
    const mug = store.products?.find((p) => p.slug === 'stoneware-mug') as Doc

    expect(sold.inventory).toBe(0)
    expect(sold.product).toBe(mug.id)
    expect(sold.options).toHaveLength(1)
    expect(sold.priceInUSD).toBe(2400)
    expect(sold.priceInUSDEnabled).toBe(true)
    expect(sold._status).toBe('published')

    const sizes = (store.variants ?? []).filter((v) => String(v.sku).startsWith('CW-SRV-'))

    expect(sizes.map((v) => v.priceInUSD).sort()).toEqual([4800, 7200])
    expect(new Set((store.variants ?? []).map((v) => v.sku)).size).toBe(variantCount)
  })

  it('draws a picture only for each new file and names them from the product', async () => {
    const { db, store } = makeDb()
    const render = vi.fn(fakePng)

    await run(db, { render })

    expect(render).toHaveBeenCalledTimes(pictureCount)
    expect(store.media?.map((m) => m.filename)).toContain('cartwright-stoneware-mug-oat.png')
    expect(store.media?.map((m) => m.filename)).toContain('cartwright-espresso-cup.png')
    expect(store.media?.every((m) => typeof m.alt === 'string' && m.alt.length > 0)).toBe(true)
  })
})

describe('running it again', () => {
  it('creates nothing the second time', async () => {
    const { calls, db, store } = makeDb()

    await run(db)

    const before = JSON.stringify(store)
    const createsBefore = calls.create
    const render = vi.fn(fakePng)
    const second = await run(db, { render })

    expect(calls.create).toBe(createsBefore)
    expect(JSON.stringify(store)).toBe(before)
    expect(render).not.toHaveBeenCalled()
    expect(Object.values(second).every((c) => c.created === 0)).toBe(true)
    expect(second.products.existing).toBe(CATALOG.length)
  })

  it('never overwrites stock or price that someone changed', async () => {
    const { db, store } = makeDb()

    await run(db)

    const variant = store.variants?.find((v) => v.sku === 'CW-MUG-OAT') as Doc
    const product = store.products?.find((p) => p.slug === 'espresso-cup') as Doc

    variant.inventory = 3
    variant.priceInUSD = 2900
    product.inventory = 1

    await run(db)

    expect(variant.inventory).toBe(3)
    expect(variant.priceInUSD).toBe(2900)
    expect(product.inventory).toBe(1)
  })

  it('creates only the variants that are missing for a product that already exists', async () => {
    const { db, store } = makeDb()

    await run(db)

    const mug = store.products?.find((p) => p.slug === 'stoneware-mug') as Doc

    store.variants = (store.variants ?? []).filter((v) => v.sku !== 'CW-MUG-CHARCOAL')

    const summary = await run(db)

    expect(summary.variants).toEqual({ created: 1, existing: variantCount - 1 })
    expect(summary.products.created).toBe(0)
    expect(store.variants.find((v) => v.sku === 'CW-MUG-CHARCOAL')?.product).toBe(mug.id)
  })

  it('leaves a product of the same slug that someone else made untouched', async () => {
    const { db, store } = makeDb()
    const own: Doc = { id: 999, inventory: 5, slug: 'salt-cellar', title: 'My own salt cellar' }

    store.products = [own]

    await run(db)

    expect(store.products.filter((p) => p.slug === 'salt-cellar')).toHaveLength(1)
    expect(own).toEqual({ id: 999, inventory: 5, slug: 'salt-cellar', title: 'My own salt cellar' })
  })

  it('reuses a Size type and options that already exist', async () => {
    const { db, store } = makeDb()

    store.variantTypes = [{ id: 500, label: 'Size', name: 'size' }]
    store.variantOptions = [{ id: 501, label: 'Small', value: 'small', variantType: 500 }]

    const summary = await run(db)

    expect(store.variantTypes.filter((t) => t.name === 'size')).toHaveLength(1)
    expect(store.variantOptions.filter((o) => o.value === 'small' && o.variantType === 500)).toHaveLength(1)
    expect(summary.variantTypes).toEqual({ created: 1, existing: 1 })
    expect(summary.variantOptions).toEqual({ created: 8, existing: 1 })

    const planter = store.variants?.find((v) => v.sku === 'CW-PLN-SMALL') as Doc

    expect(planter.options).toEqual([501])
  })
})

describe('a dry run', () => {
  it('creates nothing but reports what a real run would create', async () => {
    const { calls, db } = makeDb()
    const render = vi.fn(fakePng)
    const dry = await run(db, { dryRun: true, render })

    expect(calls.create).toBe(0)
    expect(render).not.toHaveBeenCalled()

    const real = await run(makeDb().db)

    expect(dry).toEqual(real)
  })
})