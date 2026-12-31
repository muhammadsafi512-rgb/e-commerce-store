/**
 * The demo catalog (decision #51): 14 ceramics products in 5 categories, with finishes, sizes and
 * stock chosen to exercise the storefront (sold out, low stock, free shipping over $75).
 *
 * Pure data plus `validateCatalog`. Prices are whole cents. Nothing here touches the database.
 */
import type { IllustrationShape } from './illustrations'

export type CategoryKey = 'bowls' | 'mugs-cups' | 'plates' | 'serveware' | 'vases-planters'

export type Finish = {
  foot?: string
  glaze: string
  label: string
  speckle?: number
}

export const FINISHES = {
  charcoal: { foot: '#C9B79C', glaze: '#3B3B3E', label: 'Charcoal', speckle: 0.03 },
  cobalt: { foot: '#C9B79C', glaze: '#3E5C8A', label: 'Cobalt' },
  cream: { glaze: '#EDE6D6', label: 'Cream' },
  oat: { foot: '#B89F7C', glaze: '#D9C9AE', label: 'Oat', speckle: 0.025 },
  sage: { foot: '#C9B79C', glaze: '#9DAF9A', label: 'Sage', speckle: 0.02 },
  terracotta: { foot: '#C9B79C', glaze: '#B8654A', label: 'Terracotta' },
} satisfies Record<string, Finish>

export type FinishKey = keyof typeof FINISHES

export const SIZES = {
  large: { label: 'Large', scale: 1, value: 'large' },
  medium: { label: 'Medium', scale: 0.85, value: 'medium' },
  small: { label: 'Small', scale: 0.7, value: 'small' },
} as const

export type SizeKey = keyof typeof SIZES

export const CATEGORIES: Record<CategoryKey, string> = {
  bowls: 'Bowls',
  'mugs-cups': 'Mugs & Cups',
  plates: 'Plates',
  serveware: 'Serveware',
  'vases-planters': 'Vases & Planters',
}

type FinishOption = { finish: FinishKey; priceCents?: number; stock: number }
type SizeOption = { priceCents: number; size: SizeKey; stock: number }

type ProductBase = {
  /** Short code used in SKUs, for example `MUG`. */
  code: string
  category: CategoryKey
  /** Paragraphs of the description. */
  description: string[]
  /** Background colour of the pictures. */
  background: string
  /** Size of the drawn piece, 1 = normal. */
  scale?: number
  shape: IllustrationShape
  slug: string
  /** One sentence for search results and link previews. */
  summary: string
  title: string
}

export type CatalogProduct = ProductBase &
  (
    | { finishes: FinishOption[]; kind: 'finishes'; priceCents: number }
    | { kind: 'plain'; priceCents: number; finish: FinishKey; stock: number }
    | { kind: 'sizes'; finish: FinishKey; sizes: SizeOption[] }
  )

const CARE = 'Dishwasher and microwave safe. Each piece is glazed by hand, so colour and speckle vary a little.'

export const CATALOG: CatalogProduct[] = [
  {
    background: '#EFE7DD',
    category: 'mugs-cups',
    code: 'MUG',
    description: [
      'A sturdy 12 oz stoneware mug with a wide, comfortable handle and a dipped glaze that stops short of the unglazed foot.',
      CARE,
    ],
    finishes: [
      { finish: 'oat', stock: 14 },
      { finish: 'charcoal', stock: 9 },
      { finish: 'sage', stock: 0 },
    ],
    kind: 'finishes',
    priceCents: 2400,
    shape: 'mug',
    slug: 'stoneware-mug',
    summary: 'A 12 oz speckled stoneware mug in three hand-dipped finishes.',
    title: 'Stoneware Mug',
  },
  {
    background: '#E3E8E4',
    category: 'mugs-cups',
    code: 'ESP',
    description: [
      'A small, thick-walled cup that keeps an espresso hot. Stacks neatly and fits most saucers.',
      CARE,
    ],
    finish: 'cream',
    kind: 'plain',
    priceCents: 1800,
    shape: 'cup',
    slug: 'espresso-cup',
    scale: 0.95,
    stock: 22,
    summary: 'A thick-walled 3 oz espresso cup in glossy cream.',
    title: 'Espresso Cup',
  },
  {
    background: '#EFE7DD',
    category: 'bowls',
    code: 'RMN',
    description: [
      'A deep, wide bowl made for noodles, broth and anything that needs room. Holds about 28 oz.',
      CARE,
    ],
    finishes: [
      { finish: 'cobalt', stock: 7 },
      { finish: 'cream', stock: 5 },
      { finish: 'charcoal', stock: 6 },
    ],
    kind: 'finishes',
    priceCents: 3400,
    shape: 'bowl',
    slug: 'ramen-bowl',
    summary: 'A deep 28 oz stoneware bowl for noodles and soups, in cobalt, cream or charcoal.',
    title: 'Ramen Bowl',
  },
  {
    background: '#E8E4DD',
    category: 'bowls',
    code: 'CRL',
    description: [
      'The everyday bowl: sized for cereal, fruit, yogurt or a quick bowl of rice.',
      CARE,
    ],
    finishes: [
      { finish: 'oat', stock: 18 },
      { finish: 'terracotta', stock: 11 },
      { finish: 'sage', stock: 2 },
    ],
    kind: 'finishes',
    priceCents: 2200,
    shape: 'bowl',
    slug: 'cereal-bowl',
    scale: 0.82,
    summary: 'An everyday 16 oz stoneware bowl in three finishes.',
    title: 'Cereal Bowl',
  },
  {
    background: '#E6ECE8',
    category: 'bowls',
    code: 'SRV',
    description: [
      'A generous serving bowl for salads, pasta and family-style meals. Choose small for sides or large for the table centrepiece.',
      CARE,
    ],
    finish: 'cream',
    kind: 'sizes',
    shape: 'bowl',
    sizes: [
      { priceCents: 4800, size: 'small', stock: 6 },
      { priceCents: 7200, size: 'large', stock: 4 },
    ],
    slug: 'serving-bowl',
    scale: 1.15,
    summary: 'A hand-glazed stoneware serving bowl in two sizes.',
    title: 'Serving Bowl',
  },
  {
    background: '#EAE6DE',
    category: 'plates',
    code: 'DNR',
    description: [
      'A 10.5 inch dinner plate with a gently dished well and a flat rim that holds a full meal without crowding.',
      CARE,
    ],
    finishes: [
      { finish: 'oat', stock: 16 },
      { finish: 'charcoal', stock: 12 },
      { finish: 'terracotta', stock: 10 },
    ],
    kind: 'finishes',
    priceCents: 2800,
    shape: 'plate',
    slug: 'dinner-plate',
    summary: 'A 10.5 inch stoneware dinner plate in three finishes.',
    title: 'Dinner Plate',
  },
  {
    background: '#E3E8E4',
    category: 'plates',
    code: 'SPS',
    description: [
      'Four 7 inch plates for toast, cheese, dessert or small plates. Sold as a set, glazed in matching sage.',
      CARE,
    ],
    finish: 'sage',
    kind: 'plain',
    priceCents: 6400,
    shape: 'plate',
    slug: 'side-plate-set',
    scale: 0.76,
    stock: 8,
    summary: 'A set of four 7 inch side plates in sage.',
    title: 'Side Plates, Set of 4',
  },
  {
    background: '#EFE9E0',
    category: 'plates',
    code: 'PST',
    description: [
      'A shallow, wide-rimmed plate that suits pasta, risotto and saucy dishes.',
      CARE,
    ],
    finish: 'cream',
    kind: 'plain',
    priceCents: 3000,
    shape: 'plate',
    slug: 'pasta-plate',
    scale: 0.95,
    stock: 12,
    summary: 'A wide-rimmed shallow plate for pasta and risotto, in cream.',
    title: 'Pasta Plate',
  },
  {
    background: '#EFE9E0',
    category: 'vases-planters',
    code: 'BUD',
    description: [
      'A slim bottle vase for a single stem or a few dried flowers. Watertight and glazed inside.',
      'Wipe clean with a damp cloth.',
    ],
    finishes: [
      { finish: 'terracotta', stock: 10 },
      { finish: 'cream', stock: 6 },
    ],
    kind: 'finishes',
    priceCents: 3600,
    shape: 'bud-vase',
    slug: 'bud-vase',
    summary: 'A slim bottle vase for single stems, in terracotta or cream.',
    title: 'Bud Vase',
  },
  {
    background: '#E6ECE8',
    category: 'vases-planters',
    code: 'FLR',
    description: [
      'A tall floor vase for branches and dried grasses. A statement piece with a heavy, stable base.',
      'Wipe clean with a damp cloth.',
    ],
    finish: 'oat',
    kind: 'plain',
    priceCents: 9800,
    shape: 'vase',
    slug: 'tall-floor-vase',
    stock: 3,
    summary: 'A tall speckled floor vase in oat, made in small numbers.',
    title: 'Tall Floor Vase',
  },
  {
    background: '#EAE6DE',
    category: 'vases-planters',
    code: 'TBL',
    description: [
      'A rounded vase that holds a full bunch of flowers on a table or shelf.',
      'Wipe clean with a damp cloth.',
    ],
    finish: 'cobalt',
    kind: 'plain',
    priceCents: 5800,
    shape: 'vase',
    slug: 'round-table-vase',
    scale: 0.72,
    stock: 9,
    summary: 'A rounded cobalt table vase for a full bunch of flowers.',
    title: 'Round Table Vase',
  },
  {
    background: '#E8E4DD',
    category: 'vases-planters',
    code: 'PLN',
    description: [
      'A tapered planter for herbs and small houseplants. Has a drainage hole; use with a saucer.',
      'Available in three sizes.',
    ],
    finish: 'terracotta',
    kind: 'sizes',
    shape: 'plant-pot',
    sizes: [
      { priceCents: 3200, size: 'small', stock: 15 },
      { priceCents: 4400, size: 'medium', stock: 10 },
      { priceCents: 6200, size: 'large', stock: 5 },
    ],
    slug: 'tabletop-planter',
    summary: 'A tapered terracotta planter in three sizes.',
    title: 'Tabletop Planter',
  },
  {
    background: '#EEE8DF',
    category: 'serveware',
    code: 'BTR',
    description: [
      'A lidded dish that keeps butter soft and fresh on the counter. The lid sits snug and lifts with a small knob.',
      CARE,
    ],
    finish: 'sage',
    kind: 'plain',
    priceCents: 3800,
    shape: 'jar',
    slug: 'lidded-butter-dish',
    stock: 11,
    summary: 'A lidded stoneware butter dish in sage.',
    title: 'Lidded Butter Dish',
  },
  {
    background: '#EFE7DD',
    category: 'serveware',
    code: 'SLT',
    description: [
      'A small lidded cellar for salt or flaky sea salt at the stove. Easy to reach into with fingers.',
      CARE,
    ],
    finish: 'oat',
    kind: 'plain',
    priceCents: 2600,
    shape: 'jar',
    slug: 'salt-cellar',
    scale: 0.62,
    stock: 15,
    summary: 'A small lidded salt cellar in speckled oat.',
    title: 'Salt Cellar',
  },
]

/** SKU of a variant: `CW-MUG-OAT`. Uppercase, so it matches what the `sku` field saves. */
export const skuFor = (code: string, option: string): string =>
  `CW-${code}-${option}`.toUpperCase().replace(/[^A-Z0-9-]/g, '')

export type SeedVariant = {
  finish?: FinishKey
  priceCents: number
  size?: SizeKey
  sku: string
  stock: number
}

/** The variants a product should have. Empty for a product without variants. */
export const variantsOf = (product: CatalogProduct): SeedVariant[] => {
  if (product.kind === 'finishes') {
    return product.finishes.map((o) => ({
      finish: o.finish,
      priceCents: o.priceCents ?? product.priceCents,
      sku: skuFor(product.code, o.finish),
      stock: o.stock,
    }))
  }

  if (product.kind === 'sizes') {
    return product.sizes.map((o) => ({
      priceCents: o.priceCents,
      size: o.size,
      sku: skuFor(product.code, o.size),
      stock: o.stock,
    }))
  }

  return []
}

/** The lowest price a shopper can pay for the product, in cents. */
export const fromPrice = (product: CatalogProduct): number => {
  const variants = variantsOf(product)

  if (variants.length > 0) return Math.min(...variants.map((v) => v.priceCents))

  return product.kind === 'sizes' ? 0 : product.priceCents
}

const isWholeCents = (value: unknown, min: number): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= min

/**
 * Checks the catalog for mistakes that would make the seed fail half-way or create bad data.
 * Returns a list of problems; an empty list means it is fine. Run by a test, and by the script
 * before it touches the database.
 */
export const validateCatalog = (catalog: CatalogProduct[] = CATALOG): string[] => {
  const problems: string[] = []
  const slugs = new Set<string>()
  const skus = new Set<string>()
  const codes = new Set<string>()

  for (const product of catalog) {
    const where = `"${product.slug}"`

    if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(product.slug)) problems.push(`${where}: bad slug`)
    if (slugs.has(product.slug)) problems.push(`${where}: duplicate slug`)
    slugs.add(product.slug)

    if (!/^[A-Z]{3}$/.test(product.code)) problems.push(`${where}: code must be 3 capital letters`)
    if (codes.has(product.code)) problems.push(`${where}: duplicate code ${product.code}`)
    codes.add(product.code)

    if (product.title.trim().length === 0) problems.push(`${where}: empty title`)
    if (product.description.length === 0) problems.push(`${where}: no description`)
    if (!(product.category in CATEGORIES)) problems.push(`${where}: unknown category`)
    if (!/^#[0-9a-fA-F]{6}$/.test(product.background)) problems.push(`${where}: bad background`)

    if (product.kind !== 'sizes' && !isWholeCents(product.priceCents, 100)) {
      problems.push(`${where}: price must be whole cents, at least 100`)
    }

    if (product.kind === 'plain' && !isWholeCents(product.stock, 0)) {
      problems.push(`${where}: stock must be a whole number, 0 or more`)
    }

    if (product.kind === 'finishes') {
      const seen = new Set<string>()

      if (product.finishes.length < 2) problems.push(`${where}: needs at least two finishes`)

      for (const option of product.finishes) {
        if (!(option.finish in FINISHES)) problems.push(`${where}: unknown finish ${option.finish}`)
        if (seen.has(option.finish)) problems.push(`${where}: duplicate finish ${option.finish}`)
        seen.add(option.finish)
      }
    }

    if (product.kind === 'sizes') {
      const seen = new Set<string>()

      if (product.sizes.length < 2) problems.push(`${where}: needs at least two sizes`)

      for (const option of product.sizes) {
        if (!(option.size in SIZES)) problems.push(`${where}: unknown size ${option.size}`)
        if (seen.has(option.size)) problems.push(`${where}: duplicate size ${option.size}`)
        seen.add(option.size)
      }
    }

    for (const variant of variantsOf(product)) {
      if (!isWholeCents(variant.priceCents, 100)) problems.push(`${variant.sku}: bad price`)
      if (!isWholeCents(variant.stock, 0)) problems.push(`${variant.sku}: bad stock`)
      if (skus.has(variant.sku)) problems.push(`${variant.sku}: duplicate SKU`)
      skus.add(variant.sku)
    }
  }

  if (catalog.length < 12) problems.push('the catalog should have at least 12 products')

  return problems
}