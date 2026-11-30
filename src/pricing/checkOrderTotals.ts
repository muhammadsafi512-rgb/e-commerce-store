/**
 * Checks that the numbers on a new order agree with each other. Pure: no database, no
 * logging, never changes its input.
 *
 * Two identities must hold on every order that carries a price breakdown (decision #40):
 *   1. the item lines add up to the subtotal:  sum(unitPrice x quantity) = subtotal
 *   2. the breakdown adds up to the charge:    subtotal - discountTotal + shippingTotal = amount
 *
 * Identity 2 is already guaranteed by `copyPricingToOrder`, so it is only a safety net here.
 * Identity 1 is the real check. It can fail when an admin changes a price between the moment
 * the PaymentIntent was created (the subtotal comes from the database then) and settlement
 * (the line snapshots are read then), see decision #33.
 *
 * Result:
 * - `skipped`: the order has no breakdown (made before step 8c, or from a transaction without
 *   one). There is nothing to compare, and old orders must not be flagged.
 * - `ok`: both identities hold and every line could be checked.
 * - `mismatch`: something is off. `reasons` are plain sentences for an admin.
 *
 * A line without a usable price snapshot is reported instead of guessed at: if the snapshot hook
 * failed open (decision #33) the total cannot be verified, which is itself worth a look.
 */

export type OrderTotalsCheck =
  | { reasons: string[]; status: 'mismatch' }
  | { status: 'ok' }
  | { status: 'skipped' }

type AnyRecord = Record<string, unknown>

const isRecord = (value: unknown): value is AnyRecord =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCents = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0

const isQuantity = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 1

/** USD only (see the non-goals in brief.md). Used for messages, never for arithmetic. */
const money = (cents: number): string => `$${(cents / 100).toFixed(2)}`

const hasValue = (value: unknown): boolean => value !== undefined && value !== null

export const checkOrderTotals = (order: unknown): OrderTotalsCheck => {
  if (!isRecord(order)) return { status: 'skipped' }

  // No subtotal means no breakdown was copied to this order: nothing to compare.
  if (!hasValue(order.subtotal)) return { status: 'skipped' }

  const { amount, discountTotal, items, shippingTotal, subtotal } = order
  const reasons: string[] = []

  // A breakdown that is present must be made of valid amounts, otherwise nothing else can be trusted.
  if (
    !isCents(subtotal) ||
    !isCents(discountTotal) ||
    !isCents(shippingTotal) ||
    !isCents(amount)
  ) {
    return {
      reasons: ['The order has a price breakdown with a missing or invalid amount, so the totals could not be checked.'],
      status: 'mismatch',
    }
  }

  // Identity 2: the breakdown adds up to what was charged.
  if (discountTotal > subtotal) {
    reasons.push(`The discount (${money(discountTotal)}) is larger than the subtotal (${money(subtotal)}).`)
  } else if (subtotal - discountTotal + shippingTotal !== amount) {
    reasons.push(
      `The order amount (${money(amount)}) does not equal subtotal (${money(subtotal)}) minus discount (${money(discountTotal)}) plus shipping (${money(shippingTotal)}).`,
    )
  }

  // Identity 1: the item lines add up to the subtotal.
  const lines: unknown[] = Array.isArray(items) ? items : []
  const unverifiable: string[] = []
  let linesTotal = 0

  lines.forEach((line, index) => {
    const label = `Item line ${index + 1}`

    if (!isRecord(line)) {
      unverifiable.push(`${label} is not readable, so its price could not be checked.`)
      return
    }
    if (!isCents(line.unitPrice)) {
      unverifiable.push(`${label} has no saved price, so its price could not be checked.`)
      return
    }
    if (!isQuantity(line.quantity)) {
      unverifiable.push(`${label} has an invalid quantity, so its price could not be checked.`)
      return
    }

    linesTotal += line.unitPrice * line.quantity
  })

  if (unverifiable.length > 0) {
    // A partial sum would be misleading, so report only what could not be checked.
    reasons.push(...unverifiable)
  } else if (!Number.isSafeInteger(linesTotal)) {
    reasons.push('The item lines add up to a number that is too large to check.')
  } else if (linesTotal !== subtotal) {
    reasons.push(
      `The item lines add up to ${money(linesTotal)}, but the order subtotal is ${money(subtotal)}. A price may have changed during checkout.`,
    )
  }

  return reasons.length === 0 ? { status: 'ok' } : { reasons, status: 'mismatch' }
}
