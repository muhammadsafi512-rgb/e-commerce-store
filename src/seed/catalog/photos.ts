/**
 * Which real photo goes on which product (decision #68). Pure: no database, no files.
 * Files are named `<Product>-<Finish>-<Plain|Scenic>.jpg` in `seed-assets/products/`.
 */
import { CATALOG, FINISHES, type CatalogProduct, type FinishKey } from './catalog'

export const PHOTO_BASE: Record<string, string> = {
  'bud-vase': 'Bud_Vase',
  'cereal-bowl': 'Cereal_Bowl',
  'dinner-plate': 'Dinner_Plate',
  'espresso-cup': 'Espresso_Cup',
  'lidded-butter-dish': 'Lidded_Butter_Dish',
  'pasta-plate': 'Pasta_Plate',
  'ramen-bowl': 'Ramen_Bowl',
  'round-table-vase': 'Round_Table_Vase',
  'salt-cellar': 'Salt_Cellar',
  'serving-bowl': 'Serving_Bowl',
  'side-plate-set': 'Side_Plates',
  'stoneware-mug': 'Stoneware_Mug',
  'tabletop-planter': 'Tabletop_Planter',
  'tall-floor-vase': 'Tall_Floor_Vase',
}

/** The serving bowl files say Oat; the product is sold in cream. */
const FILE_FINISH: Record<string, string> = { 'serving-bowl': 'Oat' }

export type Photo = {
  alt: string
  /** Set only when the picture belongs to one finish. Unset pictures show for every option. */
  finish?: FinishKey
  /** File name in the photo folder. */
  source: string
  /** File name in the media collection. */
  upload: string
}

/** The gallery a product should have, in order: plain then scenic for each finish. */
export const photosFor = (product: CatalogProduct): Photo[] => {
  const base = PHOTO_BASE[product.slug]

  if (!base) throw new Error(`No photo name for "${product.slug}"`)

  const finishes =
    product.kind === 'finishes' ? product.finishes.map((o) => o.finish) : [product.finish]

  return finishes.flatMap((finish) =>
    (['Plain', 'Scenic'] as const).map((view) => {
      const label = FINISHES[finish].label

      return {
        alt: `${product.title} in ${label}${view === 'Scenic' ? ', styled' : ''}`,
        ...(product.kind === 'finishes' ? { finish } : {}),
        source: `${base}-${FILE_FINISH[product.slug] ?? label}-${view}.jpg`,
        upload: `cartwright-${product.slug}-${finish}-${view.toLowerCase()}.jpg`,
      }
    }),
  )
}

export const allPhotos = (catalog: CatalogProduct[] = CATALOG): Photo[] =>
  catalog.flatMap(photosFor)

/** True for a picture this project created: a drawn placeholder or one of these photos. */
export const isOurPicture = (slug: string, filename: unknown): boolean =>
  typeof filename === 'string' &&
  new RegExp(
    `^cartwright-${slug}(-(small|medium|large|${Object.keys(FINISHES).join('|')}))?(-\\d+)?\\.png$|` +
      `^cartwright-${slug}-(${Object.keys(FINISHES).join('|')})-(plain|scenic)(-\\d+)?\\.jpg$`,
  ).test(filename)

/**
 * The store id inside a Blob token (`vercel_blob_rw_<storeId>_<secret>`). Safe to print;
 * the secret is never returned. Used to check which store an upload will go to (#67).
 */
export const blobStoreId = (token: string | undefined): string | null => {
  const match = /^vercel_blob_rw_([A-Za-z0-9]+)_[A-Za-z0-9]+$/.exec(token?.trim() ?? '')

  return match?.[1] ?? null
}