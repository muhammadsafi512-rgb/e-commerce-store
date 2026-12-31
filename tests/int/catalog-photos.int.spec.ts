import { describe, expect, it } from 'vitest'

import { CATALOG } from '../../src/seed/catalog/catalog'
import { allPhotos, blobStoreId, isOurPicture, photosFor } from '../../src/seed/catalog/photos'
import { uploadPhotos, type PhotoDb } from '../../src/seed/catalog/uploadPhotos'

type Row = { id: number } & Record<string, any>

const mug = CATALOG.find((p) => p.slug === 'stoneware-mug')!
const vase = CATALOG.find((p) => p.slug === 'tall-floor-vase')!

const fake = (over: Partial<Row> = {}) => {
  const media: Row[] = [{ id: 1, filename: 'cartwright-tall-floor-vase.png' }]
  const product: Row = {
    id: 50,
    slug: vase.slug,
    _status: 'published',
    gallery: [{ image: 1 }],
    inventory: 3, // stale version value
    meta: { title: 'T', image: 1 },
    ...over,
  }
  const updates: any[] = []
  const db = {
    find: async ({ collection, where }: any) => {
      if (collection === 'products') return { docs: [product] }
      if (collection === 'media') {
        const hit = media.find((m) =>
          where.id ? m.id === where.id.equals : m.filename === where.filename.equals,
        )
        return { docs: hit ? [hit] : [] }
      }
      if (collection === 'variantTypes') return { docs: [{ id: 7 }] }
      return { docs: [] }
    },
    create: async ({ file }: any) => {
      const doc = { id: media.length + 1, filename: file.name }
      media.push(doc)
      return doc
    },
    update: async (args: any) => {
      updates.push(args)
      Object.assign(product, args.data)
    },
    db: { findOne: async () => ({ inventory: 1 }) },
  } as unknown as PhotoDb

  return { db, media, updates }
}

const run = (db: PhotoDb, dryRun = false) =>
  uploadPhotos({ catalog: [vase], db, dryRun, read: () => Buffer.from('x') })

describe('catalog photos', () => {
  it('names 46 distinct photos, two per finish', () => {
    expect(allPhotos()).toHaveLength(46)
    expect(new Set(allPhotos().map((p) => p.upload)).size).toBe(46)
    expect(photosFor(mug).map((p) => p.finish)).toEqual([
      'oat', 'oat', 'charcoal', 'charcoal', 'sage', 'sage',
    ])
  })

  it('recognises only this product’s pictures', () => {
    expect(isOurPicture('bud-vase', 'cartwright-bud-vase-cream.png')).toBe(true)
    expect(isOurPicture('bud-vase', 'cartwright-bud-vase-cream-scenic.jpg')).toBe(true)
    expect(isOurPicture('bud-vase', 'my-own.jpg')).toBe(false)
    expect(isOurPicture('bud-vase', 'cartwright-tall-floor-vase.png')).toBe(false)
  })

  it('reads the store id and never the secret', () => {
    expect(blobStoreId('vercel_blob_rw_AbC123_secretpart')).toBe('AbC123')
    expect(blobStoreId('nonsense')).toBeNull()
  })

  it('replaces the gallery and keeps the real stock', async () => {
    const { db, updates } = fake()
    const summary = await run(db)
    expect(summary).toMatchObject({ picturesUploaded: 2, productsUpdated: 1, skipped: [] })
    expect(updates[0].data).toMatchObject({
      inventory: 1,
      gallery: [{ image: 2 }, { image: 3 }],
      meta: { title: 'T', image: 2 },
    })
  })

  it('changes nothing on a second run', async () => {
    const { db, updates } = fake()
    await run(db)
    expect(await run(db)).toMatchObject({ picturesUploaded: 0, productsDone: 1 })
    expect(updates).toHaveLength(1)
  })

  it('writes nothing on a dry run', async () => {
    const { db, media, updates } = fake()
    await run(db, true)
    expect(media).toHaveLength(1)
    expect(updates).toHaveLength(0)
  })

  it('skips drafts and hand-added pictures', async () => {
    for (const over of [{ _status: 'draft' }, { gallery: [{ image: 99 }] }]) {
      const { db, media, updates } = fake(over)
      expect((await run(db)).skipped).toHaveLength(1)
      expect(media).toHaveLength(1)
      expect(updates).toHaveLength(0)
    }
  })
})