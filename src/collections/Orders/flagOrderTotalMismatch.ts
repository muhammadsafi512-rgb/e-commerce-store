import type { CollectionBeforeChangeHook } from 'payload'

import { appendAttentionReason } from '@/collections/Orders/attentionReason'
import { checkOrderTotals } from '@/pricing/checkOrderTotals'

/**
 * Flags a new order for admin follow-up when its numbers do not agree (decisions #23, #33, #43).
 *
 * Runs on the order, after `snapshotOrderItems` (line prices) and `copyPricingToOrder`
 * (subtotal, discount, shipping). It compares the item lines with the subtotal, and the
 * breakdown with the amount that was charged (`checkOrderTotals`). On a mismatch it sets
 * `needsAttention` and a readable `attentionReason` in the SAME write that creates the order, so
 * no extra database statement runs inside settlement.
 *
 * This hook runs INSIDE payment settlement, after the customer has paid, so it must never get
 * in the way of the order being created:
 * - Create only. It does nothing on later updates.
 * - Fail-open: any problem is logged and the order is saved unflagged. A missing flag is better
 *   than a lost order.
 * - It does no database reads or writes at all, and does not use `req` except for the logger.
 * - It only ever sets `needsAttention` and `attentionReason`. It never changes `amount`,
 *   `items`, the breakdown, `status` or anything on the transaction.
 * - It keeps any reason already on the data.
 * - An order with no breakdown (old orders, or a transaction without one) is not flagged.
 *
 * What it does NOT do: it does not refuse the order and does not fix the numbers. The customer
 * was charged `amount`, which stays as it is; an admin decides what to do (refund, adjust, or
 * accept) and unticks the flag.
 */
export const flagOrderTotalMismatch: CollectionBeforeChangeHook = async ({
  data,
  operation,
  req,
}) => {
  if (operation !== 'create') return data

  try {
    const result = checkOrderTotals(data)

    if (result.status !== 'mismatch') return data

    try {
      req.payload.logger.warn({
        msg: 'Order flagged for attention: its totals do not add up',
        reasons: result.reasons,
      })
    } catch {
      // Logging must not throw either.
    }

    return {
      ...data,
      attentionReason: appendAttentionReason(data?.attentionReason, result.reasons),
      needsAttention: true,
    }
  } catch (error) {
    try {
      req.payload.logger.error({ err: error, msg: 'Could not check the order totals; the order was saved' })
    } catch {
      // Logging must not throw either.
    }

    return data
  }
}
