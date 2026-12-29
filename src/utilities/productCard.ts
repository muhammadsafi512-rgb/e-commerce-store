/**
 * What a product card shows: price and stock badge. Pure, no database.
 * Display only: checkout re-reads prices and stock on the server.
 */

/** At or under this many pieces in total, the card says "Only N left". */
export const LOW_STOCK_LIMIT = 3

export type CardProduct = {
  enableVariants?: boolean | null
  inventory?: number | null
  priceInUSD?: number | null
  variants?: { docs?: unknown[] | null } | null
}

export type CardBadge = null | { kind: 'low'; left: number } | { kind: 'sold_out' }

export type CardInfo = {
  badge: CardBadge
  /** True when variants have different prices, so the card says "From". */
  from: boolean
  price: null | number
}

type Variant = { inventory?: number | null; priceInUSD?: number | null }

const isVariant = (value: unknown): value is Variant => typeof value === 'object' && value !== null

const badgeFor = (stock: (null | number | undefined)[]): CardBadge => {
  // A missing number means stock is not tracked, so nothing is claimed about it.
  if (!stock.length || stock.some((n) => typeof n !== 'number')) return null

  const left = (stock as number[]).reduce((sum, n) => sum + Math.max(n, 0), 0)

  if (left === 0) return { kind: 'sold_out' }

  return left <= LOW_STOCK_LIMIT ? { kind: 'low', left } : null
}

export const productCardInfo = (product: CardProduct): CardInfo => {
  const variants = (product.variants?.docs ?? []).filter(isVariant)

  if (product.enableVariants && variants.length) {
    const prices = variants
      .map((v) => v.priceInUSD)
      .filter((n): n is number => typeof n === 'number')
    const price = prices.length ? Math.min(...prices) : null

    return {
      badge: badgeFor(variants.map((v) => v.inventory)),
      from: prices.some((n) => n !== price),
      price,
    }
  }

  return {
    // With variants switched on but none loaded, the product's own stock means nothing.
    badge: product.enableVariants ? null : badgeFor([product.inventory]),
    from: false,
    price: typeof product.priceInUSD === 'number' ? product.priceInUSD : null,
  }
}