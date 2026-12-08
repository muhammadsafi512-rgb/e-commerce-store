/**
 * Stock notices for the cart and checkout pages (decision #50). Pure: no database, no React,
 * never throws on odd data. Safe to import in the browser.
 *
 * DISPLAY ONLY. Two sources feed it:
 * - the cart itself: the storefront loads each cart line's product and variant with their
 *   `inventory` (see `providers/index.tsx`), so a sold-out line can be marked before the
 *   shopper tries to pay;
 * - the server's answer when "Go to payment" is refused because of stock
 *   (`CartItemsUnavailable`, `withCheckoutValidation`), which lists every short line.
 *
 * The server stays the authority: checkout re-reads stock from the database and refuses the
 * payment whatever the page shows. The rule here matches the server's: stock is only enforced
 * when `inventory` is a number, and a line is short when its total quantity (summed over lines
 * of the same product or variant) is above it.
 */

/** Same value as the server's answer. Kept here so the browser never imports server code. */
export const CART_UNAVAILABLE_CODE = 'CartItemsUnavailable'

export type StockStatus = 'limited' | 'ok' | 'sold_out'

export type LineAvailability = {
  /** How many can be bought, never below 0. Null when stock is not tracked or unknown. */
  available: null | number
  status: StockStatus
}

/** One short line as reported by the server. */
export type ServerShortage = {
  available: number
  product: number | string
  requested: number
  variant?: number | string
}

type AnyRecord = Record<string, unknown>
type Id = number | string

const OK: LineAvailability = { available: null, status: 'ok' }

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const toId = (value: unknown): Id | undefined => {
  const id = isRecord(value) ? value.id : value

  if (typeof id === 'number' && Number.isFinite(id)) return id
  if (typeof id === 'string' && id.length > 0) return id

  return undefined
}

const quantityOf = (value: unknown): number =>
  typeof value === 'number' && Number.isInteger(value) && value >= 1 ? value : 1

/** `variant:ID` for a line with a variant, else `product:ID`. Same keys as the server's. */
const stockKey = (product: Id | undefined, variant: Id | undefined): null | string => {
  if (variant !== undefined) return `variant:${String(variant)}`
  if (product !== undefined) return `product:${String(product)}`

  return null
}

const statusFor = (available: number, requested: number): StockStatus => {
  if (available <= 0) return 'sold_out'
  if (available < requested) return 'limited'

  return 'ok'
}

/**
 * Availability of every cart line, in the same order as `items`. A line whose product or
 * variant was not loaded, or does not track stock, is `ok` (unknown is never reported as short).
 */
export const cartAvailability = (items: unknown): LineAvailability[] => {
  if (!Array.isArray(items)) return []

  const lines = items.map((raw) => {
    const item = isRecord(raw) ? raw : {}
    const hasVariant = item.variant !== undefined && item.variant !== null && item.variant !== ''

    // The variant holds the stock of a line that has one, the product otherwise.
    const target = hasVariant ? item.variant : item.product
    const inventory = isRecord(target) ? target.inventory : undefined

    return {
      inventory: typeof inventory === 'number' && Number.isFinite(inventory) ? inventory : null,
      key: stockKey(toId(item.product), hasVariant ? toId(item.variant) : undefined),
      quantity: quantityOf(item.quantity),
    }
  })

  // Lines of the same product or variant share one stock.
  const requested = new Map<string, number>()

  for (const line of lines) {
    if (line.key) requested.set(line.key, (requested.get(line.key) ?? 0) + line.quantity)
  }

  return lines.map((line) => {
    if (line.inventory === null || line.key === null) return OK

    const available = Math.max(0, Math.floor(line.inventory))

    return { available, status: statusFor(available, requested.get(line.key) ?? line.quantity) }
  })
}

/**
 * Reads the shortages out of the error message the checkout page receives when the server
 * refuses a payment for stock. Returns null for any other error. Entries that are not
 * well-formed are dropped, so the result can be empty for a `CartItemsUnavailable` answer.
 */
export const shortagesFromError = (message: unknown): null | ServerShortage[] => {
  if (typeof message !== 'string') return null

  let parsed: unknown

  try {
    parsed = JSON.parse(message)
  } catch {
    return null
  }

  if (!isRecord(parsed) || !isRecord(parsed.cause)) return null
  if (parsed.cause.code !== CART_UNAVAILABLE_CODE) return null

  const items = Array.isArray(parsed.cause.items) ? parsed.cause.items : []
  const shortages: ServerShortage[] = []

  for (const entry of items) {
    if (!isRecord(entry)) continue

    const product = toId(entry.product)
    const variant = entry.variant === undefined ? undefined : toId(entry.variant)
    const { available, requested } = entry

    if (product === undefined) continue
    if (entry.variant !== undefined && variant === undefined) continue
    if (typeof available !== 'number' || !Number.isSafeInteger(available) || available < 0) continue
    if (typeof requested !== 'number' || !Number.isSafeInteger(requested) || requested < 1) continue

    shortages.push({ available, product, requested, ...(variant !== undefined ? { variant } : {}) })
  }

  return shortages
}

/** Availability of every cart line according to the server's list of short lines. */
export const availabilityFromShortages = (
  items: unknown,
  shortages: null | ServerShortage[] | undefined,
): LineAvailability[] => {
  if (!Array.isArray(items)) return []

  const byKey = new Map<string, ServerShortage>()

  for (const shortage of shortages ?? []) {
    const key = stockKey(shortage.product, shortage.variant)
    if (key) byKey.set(key, shortage)
  }

  return items.map((raw) => {
    const item = isRecord(raw) ? raw : {}
    const hasVariant = item.variant !== undefined && item.variant !== null && item.variant !== ''
    const key = stockKey(toId(item.product), hasVariant ? toId(item.variant) : undefined)
    const shortage = key ? byKey.get(key) : undefined

    if (!shortage) return OK

    return {
      available: shortage.available,
      status: statusFor(shortage.available, shortage.requested),
    }
  })
}

const RANK: Record<StockStatus, number> = { limited: 1, ok: 0, sold_out: 2 }

/** The worse of two availability lists, line by line. `preferred` wins a tie. */
export const worstAvailability = (
  preferred: LineAvailability[],
  other: LineAvailability[],
): LineAvailability[] => {
  const length = Math.max(preferred.length, other.length)

  return Array.from({ length }, (_, index) => {
    const a = preferred[index] ?? OK
    const b = other[index] ?? OK

    return RANK[b.status] > RANK[a.status] ? b : a
  })
}

export const hasStockProblem = (list: LineAvailability[]): boolean =>
  list.some((line) => line.status !== 'ok')

/** The text under a line, or null when the line is fine. */
export const stockNoticeText = (line: LineAvailability | null | undefined): null | string => {
  if (!line) return null

  if (line.status === 'sold_out') return 'Sold out. Remove it to continue.'

  if (line.status === 'limited' && line.available !== null) {
    return `Only ${line.available} left. Lower the quantity to continue.`
  }

  return null
}