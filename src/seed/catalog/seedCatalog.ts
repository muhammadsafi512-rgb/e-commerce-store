/**
 * Adds the demo catalog to a database (decision #51).
 *
 * ADDITIVE and IDEMPOTENT: it only ever creates. Everything is looked up first (category by slug,
 * variant type by name, option by type and value, picture by file name, product by slug, variant by
 * SKU) and is skipped when it exists, so running it twice changes nothing, and it never overwrites
 * a price or a stock number someone has changed. It never deletes anything and never touches
 * orders, carts or transactions.
 *
 * It talks to Payload through the narrow `SeedDb` type so tests can use a fake.
 */
import {
  CATALOG,
  CATEGORIES,
  FINISHES,
  SIZES,
  fromPrice,
  variantsOf,
  type CatalogProduct,
  type FinishKey,
  type SizeKey,
} from './catalog'
import { renderIllustration, type IllustrationSpec } from './illustrations'

type Id = number | string
type Doc = { id: Id } & Record<string, unknown>

export type SeedFile = { data: Buffer; mimetype: string; name: string; size: number }

/** The two Payload Local API calls the seed uses. The real `payload` is cast to this in the script. */
export type SeedDb = {
  create: (args: {
    collection: string
    context?: Record<string, unknown>
    data: Record<string, unknown>
    depth?: number
    file?: SeedFile
    overrideAccess?: boolean
  }) => Promise<Doc>
  find: (args: {
    collection: string
    depth?: number
    limit?: number
    overrideAccess?: boolean
    pagination?: boolean
    where: Record<string, unknown>
  }) => Promise<{ docs: Doc[] }>
}

type Count = { created: number; existing: number }

export type SeedSummary = Record<
  'categories' | 'media' | 'products' | 'variantOptions' | 'variantTypes' | 'variants',
  Count
>

export type SeedOptions = {
  catalog?: CatalogProduct[]
  db: SeedDb
  /** Look up and report, create nothing. */
  dryRun?: boolean
  log?: (message: string) => void
  /** Draws a picture. Replaced in tests to keep them fast. */
  render?: (spec: IllustrationSpec) => Buffer
}

const DRY_RUN_ID_PREFIX = 'dry-run-'

const emptyCount = (): Count => ({ created: 0, existing: 0 })

/** A Lexical rich text value made of plain paragraphs, the shape the description field stores. */
export const paragraphs = (texts: string[]) => ({
  root: {
    type: 'root',
    children: texts.map((text) => ({
      type: 'paragraph',
      children: [{ type: 'text', detail: 0, format: 0, mode: 'normal', style: '', text, version: 1 }],
      direction: 'ltr',
      format: '',
      indent: 0,
      textFormat: 0,
      version: 1,
    })),
    direction: 'ltr',
    format: '',
    indent: 0,
    version: 1,
  },
})

const sizeLabel = (key: SizeKey): string => SIZES[key].label
const finishLabel = (key: FinishKey): string => FINISHES[key].label

export const seedCatalog = async ({
  catalog = CATALOG,
  db,
  dryRun = false,
  log = () => {},
  render = renderIllustration,
}: SeedOptions): Promise<SeedSummary> => {
  const summary: SeedSummary = {
    categories: emptyCount(),
    media: emptyCount(),
    products: emptyCount(),
    variantOptions: emptyCount(),
    variantTypes: emptyCount(),
    variants: emptyCount(),
  }

  let fakeId = 0

  const findOne = async (collection: string, where: Record<string, unknown>) => {
    // On a dry run a parent that "would be created" has a placeholder id. Nothing can exist under
    // it yet, and the database must never be asked about it.
    if (JSON.stringify(where).includes(`"${DRY_RUN_ID_PREFIX}`)) return undefined

    const result = await db.find({ collection, depth: 0, limit: 1, overrideAccess: true, pagination: false, where })

    return result.docs[0]
  }

  /** Finds the document, or creates it (or pretends to, on a dry run). */
  const findOrCreate = async (
    key: keyof SeedSummary,
    collection: string,
    where: Record<string, unknown>,
    data: Record<string, unknown>,
    label: string,
    file?: SeedFile,
  ): Promise<{ doc: Doc; created: boolean }> => {
    const found = await findOne(collection, where)

    if (found) {
      summary[key].existing += 1
      log(`  = ${label} (already there)`)

      return { created: false, doc: found }
    }

    summary[key].created += 1

    if (dryRun) {
      fakeId += 1
      log(`  + ${label} (would create)`)

      return { created: true, doc: { id: `${DRY_RUN_ID_PREFIX}${fakeId}` } }
    }

    const doc = await db.create({
      collection,
      context: { disableRevalidate: true },
      data,
      depth: 0,
      overrideAccess: true,
      ...(file ? { file } : {}),
    })

    log(`  + ${label}`)

    return { created: true, doc }
  }

  log('Categories')

  const categoryIds = new Map<string, Id>()

  for (const [slug, title] of Object.entries(CATEGORIES)) {
    const { doc } = await findOrCreate('categories', 'categories', { slug: { equals: slug } }, { slug, title }, title)
    categoryIds.set(slug, doc.id)
  }

  log('Variant types and options')

  const needsFinish = catalog.some((p) => p.kind === 'finishes')
  const needsSize = catalog.some((p) => p.kind === 'sizes')
  const typeIds = new Map<string, Id>()
  const optionIds = new Map<string, Id>()

  const ensureType = async (name: string, label: string) => {
    const { doc } = await findOrCreate('variantTypes', 'variantTypes', { name: { equals: name } }, { label, name }, `type ${label}`)
    typeIds.set(name, doc.id)

    return doc.id
  }

  const ensureOption = async (typeName: string, typeId: Id, value: string, label: string) => {
    const { doc } = await findOrCreate(
      'variantOptions',
      'variantOptions',
      { and: [{ variantType: { equals: typeId } }, { value: { equals: value } }] },
      { label, value, variantType: typeId },
      `option ${typeName}/${label}`,
    )

    optionIds.set(`${typeName}:${value}`, doc.id)
  }

  if (needsFinish) {
    const typeId = await ensureType('finish', 'Finish')
    const used = new Set(catalog.flatMap((p) => (p.kind === 'finishes' ? p.finishes.map((o) => o.finish) : [])))

    for (const key of used) await ensureOption('finish', typeId, key, finishLabel(key))
  }

  if (needsSize) {
    const typeId = await ensureType('size', 'Size')
    const used = new Set(catalog.flatMap((p) => (p.kind === 'sizes' ? p.sizes.map((o) => o.size) : [])))

    for (const key of used) await ensureOption('size', typeId, SIZES[key].value, sizeLabel(key))
  }

  const picture = async (product: CatalogProduct, fileKey: string, alt: string, finish: FinishKey, scale: number) => {
    const name = `cartwright-${product.slug}${fileKey ? `-${fileKey}` : ''}.png`
    const found = await findOne('media', { filename: { equals: name } })

    if (found) {
      summary.media.existing += 1
      log(`  = picture ${name} (already there)`)

      return found.id
    }

    if (dryRun) {
      summary.media.created += 1
      fakeId += 1
      log(`  + picture ${name} (would create)`)

      return `${DRY_RUN_ID_PREFIX}${fakeId}`
    }

    const look = FINISHES[finish] as { foot?: string; glaze: string; speckle?: number }
    const data = render({
      background: product.background,
      glaze: look.glaze,
      scale: (product.scale ?? 1) * scale,
      shape: product.shape,
      ...(look.foot ? { foot: look.foot } : {}),
      ...(look.speckle ? { speckle: look.speckle } : {}),
    })

    const { doc } = await findOrCreate(
      'media',
      'media',
      { filename: { equals: name } },
      { alt },
      `picture ${name}`,
      { data, mimetype: 'image/png', name, size: data.length },
    )

    return doc.id
  }

  for (const product of catalog) {
    log(`Product: ${product.title}`)

    const variants = variantsOf(product)
    const gallery: Array<{ image: Id; variantOption?: Id }> = []

    if (product.kind === 'finishes') {
      for (const option of product.finishes) {
        const image = await picture(
          product,
          option.finish,
          `${product.title} in ${finishLabel(option.finish)}`,
          option.finish,
          1,
        )
        const variantOption = optionIds.get(`finish:${option.finish}`)

        gallery.push({ image, ...(variantOption !== undefined ? { variantOption } : {}) })
      }
    } else if (product.kind === 'sizes') {
      for (const option of product.sizes) {
        const image = await picture(
          product,
          option.size,
          `${product.title}, ${sizeLabel(option.size).toLowerCase()}`,
          product.finish,
          SIZES[option.size].scale,
        )
        const variantOption = optionIds.get(`size:${SIZES[option.size].value}`)

        gallery.push({ image, ...(variantOption !== undefined ? { variantOption } : {}) })
      }
    } else {
      const image = await picture(product, '', `${product.title} in ${finishLabel(product.finish)}`, product.finish, 1)

      gallery.push({ image })
    }

    const firstImage = gallery[0]?.image
    const categoryId = categoryIds.get(product.category)
    const typeName = product.kind === 'finishes' ? 'finish' : product.kind === 'sizes' ? 'size' : null
    const typeId = typeName ? typeIds.get(typeName) : undefined

    const { doc: productDoc } = await findOrCreate(
      'products',
      'products',
      { slug: { equals: product.slug } },
      {
        _status: 'published',
        categories: categoryId !== undefined ? [categoryId] : [],
        description: paragraphs(product.description),
        enableVariants: variants.length > 0,
        gallery,
        layout: [],
        meta: {
          description: product.summary,
          ...(firstImage !== undefined ? { image: firstImage } : {}),
          title: `${product.title} | Cartwright`,
        },
        priceInUSD: fromPrice(product),
        priceInUSDEnabled: true,
        slug: product.slug,
        title: product.title,
        ...(variants.length > 0
          ? { inventory: 0, variantTypes: typeId !== undefined ? [typeId] : [] }
          : { inventory: product.kind === 'plain' ? product.stock : 0 }),
      },
      product.title,
    )

    // Variants, one per SKU. Also repairs a product whose variants were left half-made by an
    // interrupted run: only the missing SKUs are created, existing ones are never changed.
    for (const variant of variants) {
      const optionKey = variant.finish
        ? `finish:${variant.finish}`
        : variant.size
          ? `size:${SIZES[variant.size].value}`
          : ''
      const optionId = optionIds.get(optionKey)

      if (optionId === undefined) {
        throw new Error(`No option was prepared for ${variant.sku}`)
      }

      await findOrCreate(
        'variants',
        'variants',
        { sku: { equals: variant.sku } },
        {
          _status: 'published',
          inventory: variant.stock,
          options: [optionId],
          priceInUSD: variant.priceCents,
          priceInUSDEnabled: true,
          product: productDoc.id,
          sku: variant.sku,
        },
        `variant ${variant.sku} (stock ${variant.stock})`,
      )
    }
  }

  return summary
}

/** One readable line per kind, for the end of the run. */
export const formatSummary = (summary: SeedSummary, dryRun: boolean): string =>
  Object.entries(summary)
    .map(([name, { created, existing }]) => `${name}: ${created} ${dryRun ? 'to create' : 'created'}, ${existing} already there`)
    .join('\n')