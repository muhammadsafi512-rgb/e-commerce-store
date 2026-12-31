/**
 * Puts the real photos on the seeded products (decision #68).
 *
 * It changes only `gallery` and `meta.image` of catalog products. It never deletes anything (old
 * placeholder pictures stay in the media library) and never touches variants, orders, carts or
 * transactions. Safe to run again: uploaded pictures and finished products are skipped. A product
 * is left alone if it has unpublished changes or a picture that someone added by hand.
 */
import { CATALOG, type CatalogProduct } from './catalog'
import { isOurPicture, photosFor } from './photos'
import type { SeedDb, SeedFile } from './seedCatalog'

type Id = number | string
type Doc = { id: Id } & Record<string, unknown>

export type PhotoDb = SeedDb & {
  find: (
    args: Parameters<SeedDb['find']>[0] & { draft?: boolean },
  ) => Promise<{ docs: Doc[] }>
  /** `payload.db`: reads the main table row, not the latest draft version. */
  db: {
    findOne: (args: {
      collection: string
      where: Record<string, unknown>
    }) => Promise<Record<string, unknown> | null>
  }
  update: (args: {
    collection: string
    context?: Record<string, unknown>
    data: Record<string, unknown>
    depth?: number
    id: Id
    overrideAccess?: boolean
  }) => Promise<unknown>
}

export type UploadSummary = {
  picturesExisting: number
  picturesUploaded: number
  productsDone: number
  productsUpdated: number
  skipped: string[]
}

export type UploadOptions = {
  catalog?: CatalogProduct[]
  db: PhotoDb
  dryRun?: boolean
  log?: (message: string) => void
  read: (source: string) => Buffer
}

const idOf = (value: unknown): Id | undefined => {
  if (typeof value === 'number' || typeof value === 'string') return value
  if (value && typeof value === 'object' && 'id' in value) return idOf(value.id)

  return undefined
}

export const uploadPhotos = async ({
  catalog = CATALOG,
  db,
  dryRun = false,
  log = () => {},
  read,
}: UploadOptions): Promise<UploadSummary> => {
  const summary: UploadSummary = {
    picturesExisting: 0,
    picturesUploaded: 0,
    productsDone: 0,
    productsUpdated: 0,
    skipped: [],
  }

  const findOne = async (collection: string, where: Record<string, unknown>, draft = false) => {
    const result = await db.find({
      collection,
      depth: 0,
      draft,
      limit: 1,
      overrideAccess: true,
      pagination: false,
      where,
    })

    return result.docs[0]
  }

  const skip = (reason: string) => {
    summary.skipped.push(reason)
    log(`  ! skipped: ${reason}`)
  }

  const finishType = await findOne('variantTypes', { name: { equals: 'finish' } })

  for (const product of catalog) {
    log(`Product: ${product.title}`)

    // draft: true returns the newest version, so unpublished edits are noticed.
    const doc = await findOne('products', { slug: { equals: product.slug } }, true)

    if (!doc) {
      skip(`${product.slug}: not in this database (run seed:catalog first)`)
      continue
    }

    if (doc._status !== 'published') {
      skip(`${product.slug}: has unpublished changes, publish or discard them first`)
      continue
    }

    const current = (Array.isArray(doc.gallery) ? doc.gallery : []) as Array<
      Record<string, unknown>
    >
    let foreign: string | undefined

    for (const item of current) {
      const imageId = idOf(item.image)
      const media =
        imageId === undefined ? undefined : await findOne('media', { id: { equals: imageId } })

      if (!media || !isOurPicture(product.slug, media.filename)) {
        foreign = String(media?.filename ?? imageId)
        break
      }
    }

    if (foreign) {
      skip(`${product.slug}: gallery has a picture added by hand (${foreign})`)
      continue
    }

    // Resolve every option before uploading, so a missing one leaves no half-done product.
    const photos = photosFor(product)
    const optionIds = new Map<string, Id>()
    let missing: string | undefined

    for (const { finish } of photos) {
      if (!finish || optionIds.has(finish)) continue

      const option = finishType
        ? await findOne('variantOptions', {
            and: [{ variantType: { equals: finishType.id } }, { value: { equals: finish } }],
          })
        : undefined

      if (option) optionIds.set(finish, option.id)
      else missing = finish
    }

    if (missing) {
      skip(`${product.slug}: no "${missing}" finish option in this database`)
      continue
    }

    const gallery: Array<{ image: Id; variantOption?: Id }> = []

    for (const photo of photos) {
      const found = await findOne('media', { filename: { equals: photo.upload } })
      let image: Id

      if (found) {
        summary.picturesExisting += 1
        image = found.id
      } else if (dryRun) {
        summary.picturesUploaded += 1
        image = `new:${photo.upload}`
        log(`  + ${photo.source} (would upload)`)
      } else {
        const data = read(photo.source)
        const file: SeedFile = {
          data,
          mimetype: 'image/jpeg',
          name: photo.upload,
          size: data.length,
        }
        const created = await db.create({
          collection: 'media',
          context: { disableRevalidate: true },
          data: { alt: photo.alt },
          depth: 0,
          file,
          overrideAccess: true,
        })
        summary.picturesUploaded += 1
        image = created.id
        log(`  + ${photo.source}`)
      }

      const variantOption = photo.finish ? optionIds.get(photo.finish) : undefined
      gallery.push({ image, ...(variantOption !== undefined ? { variantOption } : {}) })
    }

    const key = (image: unknown, option: unknown) => `${idOf(image)}:${idOf(option) ?? ''}`
    const same =
      current.length === gallery.length &&
      gallery.every(
        (g, i) => key(g.image, g.variantOption) === key(current[i]?.image, current[i]?.variantOption),
      )

    if (same) {
      summary.productsDone += 1
      log('  = already has these photos')
      continue
    }

    summary.productsUpdated += 1

    if (dryRun) {
      log('  ~ gallery (would replace)')
      continue
    }

    // Decision #42: settlement lowers stock on the main row only. An update starts from the
    // latest version, which can hold an older number, so send the real one back explicitly.
    const row = await db.db.findOne({ collection: 'products', where: { id: { equals: doc.id } } })

    if (!row) throw new Error(`${product.slug}: could not read the current stock`)

    const meta = (doc.meta ?? {}) as Record<string, unknown>

    await db.update({
      collection: 'products',
      context: { disableRevalidate: true },
      data: {
        _status: 'published',
        gallery,
        meta: { ...meta, image: gallery[0]?.image },
        ...(typeof row.inventory === 'number' ? { inventory: row.inventory } : {}),
      },
      depth: 0,
      id: doc.id,
      overrideAccess: true,
    })
    log('  ~ gallery replaced')
  }

  return summary
}