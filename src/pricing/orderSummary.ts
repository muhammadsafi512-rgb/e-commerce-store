import type { Order, Product, Variant } from '@/payload-types'

/**
 * Builds what the order page shows, from an order read with `depth: 2`. Pure: no database,
 * no logging, never changes its input, never throws on odd data.
 *
 * Why it exists (decisions #33, #40, week 5): the order page used to show the LIVE product
 * and its LIVE price, so editing or deleting a product changed old orders. Orders now keep a
 * snapshot of title, variant, SKU and unit price per line, and a price breakdown. This file
 * decides what is safe to show from them.
 *
 * Lines:
 * - Title, variant, SKU and unit price come from the snapshot on the line.
 * - An older line without a snapshot falls back to the live product title and the live
 *   variant option labels. It gets NO price: a live price on an old order could be wrong,
 *   and no price is better than a wrong one.
 * - The live product and variant are passed through only for the link and the picture.
 *
 * Breakdown (subtotal, discount, shipping, total):
 * - Shown only when all four amounts are whole cents and
 *   subtotal - discountTotal + shippingTotal = amount (the same rule `copyPricingToOrder`
 *   used when it copied them). Otherwise `breakdown` is null and the page shows only the total.
 * - It never exposes `needsAttention` or `attentionReason`: those are for admins.
 */

export type OrderSummaryLine = {
  /** Stable React key. */
  key: string
  quantity: null | number
  sku: null | string
  /** Snapshot title, else the live product title, else null (nothing is known about the item). */
  title: null | string
  /** Whole cents. Null when the line has no price snapshot. */
  unitPrice: null | number
  /** unitPrice x quantity in whole cents. Null when either is missing. */
  lineTotal: null | number
  /** Live product, only when it still exists. Used for the link and the picture. */
  product: null | Product
  /** Live variant, only when it still exists. */
  variant: null | Variant
  variantTitle: null | string
}

export type OrderBreakdown = {
  discountCode: null | string
  discountTotal: number
  shippingTotal: number
  subtotal: number
  total: number
}

export type OrderSummary = {
  breakdown: null | OrderBreakdown
  lines: OrderSummaryLine[]
}

type OrderInput = Partial<
  Pick<Order, 'amount' | 'discountCode' | 'discountTotal' | 'items' | 'shippingTotal' | 'subtotal'>
>

type AnyRecord = Record<string, unknown>

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCents = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isQuantity = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1

const text = (value: unknown): null | string =>
  typeof value === 'string' && value.trim().length > 0 ? value : null

/** A populated relationship is an object with an id. A bare id means the document was not loaded. */
const populated = <T>(value: unknown): null | T =>
  isRecord(value) && 'id' in value ? (value as unknown as T) : null

/** Option labels of a live variant, for example "Large, Blue". Used only for old lines. */
const optionLabels = (variant: null | Variant): null | string => {
  if (!variant || !Array.isArray(variant.options)) return null

  const labels = variant.options
    .map((option) => (isRecord(option) ? text(option.label) : null))
    .filter((label): label is string => label !== null)

  return labels.length > 0 ? labels.join(', ') : null
}

export const readOrderBreakdown = (order: unknown): null | OrderBreakdown => {
  if (!isRecord(order)) return null

  const { amount, discountCode, discountTotal, shippingTotal, subtotal } = order

  if (!isCents(subtotal) || !isCents(discountTotal) || !isCents(shippingTotal) || !isCents(amount)) {
    return null
  }

  if (discountTotal > subtotal) return null
  if (subtotal - discountTotal + shippingTotal !== amount) return null

  return {
    discountCode: text(discountCode),
    discountTotal,
    shippingTotal,
    subtotal,
    total: amount,
  }
}

const buildLine = (item: unknown, index: number): OrderSummaryLine => {
  const record = isRecord(item) ? item : {}

  const product = populated<Product>(record.product)
  const variant = populated<Variant>(record.variant)

  const quantity = isQuantity(record.quantity) ? record.quantity : null
  const unitPrice = isCents(record.unitPrice) ? record.unitPrice : null

  const lineTotal =
    unitPrice !== null && quantity !== null && Number.isSafeInteger(unitPrice * quantity)
      ? unitPrice * quantity
      : null

  return {
    key: typeof record.id === 'string' && record.id ? record.id : `line-${index}`,
    lineTotal,
    product,
    quantity,
    sku: text(record.sku),
    title: text(record.productTitle) ?? text(product?.title),
    unitPrice,
    variant,
    variantTitle: text(record.variantTitle) ?? optionLabels(variant),
  }
}

export const buildOrderSummary = (order: OrderInput): OrderSummary => {
  const items: unknown[] = Array.isArray(order?.items) ? order.items : []

  return {
    breakdown: readOrderBreakdown(order),
    lines: items.map(buildLine),
  }
}