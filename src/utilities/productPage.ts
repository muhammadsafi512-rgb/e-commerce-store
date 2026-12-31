/**
 * What the product page shows for the chosen variant. Pure: no database, no React.
 * Display only: checkout re-reads prices and stock on the server.
 */
import { LOW_STOCK_LIMIT } from '@/utilities/productCard'

type Id = number | string
type Ref<T> = Id | null | T | undefined

export type PageVariantType = {
  id: Id
  label?: null | string
  options?: null | { docs?: null | unknown[] }
}

export type PageOption = {
  id: Id
  label?: null | string
  value?: null | string
  variantType?: Ref<PageVariantType>
}

export type PageVariant = {
  id: Id
  inventory?: null | number
  options?: null | Ref<PageOption>[]
  priceInUSD?: null | number
  sku?: null | string
}

export type PageGalleryItem = { variantOption?: Ref<{ id: Id }> }

export type OptionChoice = {
  id: Id
  label: string
  selected: boolean
  soldOut: boolean
  value: string
  /** The variant to switch to when this choice is clicked. */
  variantID: Id
}

export type OptionGroup = { choices: OptionChoice[]; id: Id; label: string }

const isDoc = <T extends { id: Id }>(value: unknown): value is T =>
  typeof value === 'object' && value !== null && 'id' in value

const idOf = (value: unknown): Id | undefined => {
  if (isDoc(value)) return value.id

  return typeof value === 'number' || typeof value === 'string' ? value : undefined
}

export const optionIDs = (variant: null | PageVariant | undefined): string[] =>
  (variant?.options ?? [])
    .map(idOf)
    .filter((id): id is Id => id !== undefined)
    .map(String)

/** A number at 0 or below is sold out. A missing number means stock is not tracked. */
const isSoldOut = (inventory: null | number | undefined): boolean =>
  typeof inventory === 'number' && inventory <= 0

/**
 * The variant the page shows. The one named in the URL if it belongs to this product.
 * Otherwise the one in the first picture (so the page matches the product card) if it is in
 * stock, then the first one in stock, then the first one.
 */
export const selectVariant = <V extends PageVariant>(
  variants: V[],
  requestedID: null | string,
  gallery: PageGalleryItem[] = [],
): undefined | V => {
  const requested = variants.find((v) => String(v.id) === requestedID)
  if (requested) return requested

  const inStock = variants.filter((v) => !isSoldOut(v.inventory))
  const pictured = idOf(gallery[0]?.variantOption)
  const fromPicture =
    pictured === undefined
      ? undefined
      : inStock.find((v) => optionIDs(v).includes(String(pictured)))

  return fromPicture ?? inStock[0] ?? variants[0]
}

/**
 * One group per variant type, listing only the options this product actually has a variant for.
 * Clicking a choice picks the variant with that option which keeps most of the other choices,
 * preferring one that is in stock.
 */
export const optionGroups = (
  variantTypes: null | Ref<PageVariantType>[] | undefined,
  variants: PageVariant[],
  selected: PageVariant | undefined,
): OptionGroup[] => {
  const selectedIDs = optionIDs(selected)

  return (variantTypes ?? []).filter(isDoc<PageVariantType>).flatMap((type) => {
    const used = new Map<string, PageOption>()

    for (const variant of variants) {
      for (const option of variant.options ?? []) {
        if (isDoc<PageOption>(option) && String(idOf(option.variantType)) === String(type.id)) {
          used.set(String(option.id), option)
        }
      }
    }

    if (!used.size) return []

    const order = (type.options?.docs ?? []).map((o) => String(idOf(o)))
    const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length)

    const choices = [...used.entries()]
      .sort(([a], [b]) => rank(a) - rank(b) || Number(a) - Number(b))
      .map(([id, option]): OptionChoice => {
        const score = (v: PageVariant) =>
          optionIDs(v).filter((x) => selectedIDs.includes(x)).length * 2 +
          (isSoldOut(v.inventory) ? 0 : 1)

        const best = variants
          .filter((v) => optionIDs(v).includes(id))
          .sort((a, b) => score(b) - score(a))[0]!

        return {
          id: option.id,
          label: option.label ?? String(option.value ?? option.id),
          selected: selectedIDs.includes(id),
          soldOut: isSoldOut(best.inventory),
          value: option.value ?? '',
          variantID: best.id,
        }
      })

    return [{ choices, id: type.id, label: type.label ?? 'Option' }]
  })
}

/**
 * Pictures for the chosen variant: those linked to one of its options plus those linked to none.
 * If that leaves nothing, all pictures.
 */
export const galleryFor = <G extends PageGalleryItem>(
  gallery: G[],
  variant: PageVariant | undefined,
): G[] => {
  const chosen = optionIDs(variant)
  const matching = gallery.filter((item) => {
    const option = idOf(item.variantOption)

    return option === undefined || chosen.includes(String(option))
  })

  return matching.length ? matching : gallery
}

export type Availability = {
  /** How many more can be added. Null when stock is not tracked. */
  canAdd: null | number
  message: null | string
  tone: 'low' | 'ok' | 'out'
}

export const availability = (
  inventory: null | number | undefined,
  inCart: number,
): Availability => {
  if (typeof inventory !== 'number') return { canAdd: null, message: null, tone: 'ok' }
  if (inventory <= 0) return { canAdd: 0, message: 'Sold out', tone: 'out' }

  const canAdd = Math.max(0, inventory - inCart)

  if (canAdd === 0) {
    return { canAdd, message: 'All available pieces are in your cart', tone: 'low' }
  }

  if (inventory <= LOW_STOCK_LIMIT) {
    return { canAdd, message: `In stock, only ${inventory} left`, tone: 'low' }
  }

  return { canAdd, message: 'In stock', tone: 'ok' }
}

/** How many of this exact product or variant the cart already holds. */
export const quantityInCart = (
  items: null | undefined | { product?: unknown; quantity?: null | number; variant?: unknown }[],
  productID: Id,
  variantID: Id | undefined,
): number =>
  (items ?? []).reduce((sum, item) => {
    const sameProduct = String(idOf(item.product)) === String(productID)
    const sameVariant = String(idOf(item.variant)) === String(variantID)

    return sameProduct && sameVariant ? sum + (item.quantity ?? 0) : sum
  }, 0)