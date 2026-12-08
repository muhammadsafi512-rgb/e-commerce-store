import type { PaymentAdapter } from '@payloadcms/plugin-ecommerce/types'

import { calculateShipping } from '@/pricing/calculateShipping'
import { evaluateDiscountCode } from '../pricing/evaluateDiscountCode'
import { findDiscountCode } from '../pricing/findDiscountCode'
import { ShippingSettingsError, getShippingSettings } from '@/pricing/getShippingSettings'
import { ShippingSettings } from '@/pricing/shippingSettings'
import { CART_UNAVAILABLE_CODE } from '../pricing/cartAvailability'
import { PRICING_CONTEXT_KEY, buildPricingBreakdown } from '../pricing/pricingBreakdown'
import { normalizeDiscountCode } from '../utilities/normalizeDiscountCode'
import {
  CheckoutStockError,
  CheckoutValidationError,
  type StockShortage,
  validateCheckoutCart,
} from './validateCheckoutCart'

/** Code the checkout page looks for to show a clear message (see CheckoutPage.tsx). */
export const DISCOUNT_REJECTED_CODE = 'DiscountCodeRejected'

/**
 * One message for every rejection reason (not found, expired, used up...), so the
 * response cannot be used to find out which codes exist. The real reason is only
 * in the server log.
 */
export const DISCOUNT_REJECTED_MESSAGE = "This discount code isn't valid for this order."


/**
 * A rejected code is answered with HTTP 200 and an `error` field instead of a throw.
 * The plugin's endpoint turns any throw into a generic 500 "Error initiating payment.",
 * but its browser client rethrows `responseData.error` as the error message, which the
 * checkout page can read (verified in plugin-ecommerce 3.92.1, re-check on upgrades).
 * Nothing has been charged or created at this point.
 */
const discountRejected = () => ({
  error: JSON.stringify({
    cause: { code: DISCOUNT_REJECTED_CODE },
    message: DISCOUNT_REJECTED_MESSAGE,
  }),
  message: DISCOUNT_REJECTED_MESSAGE,
})

/** Code the checkout page looks for to name the items that are sold out or short (decision #50). */
export { CART_UNAVAILABLE_CODE }

export const CART_UNAVAILABLE_MESSAGE =
  'Some items in your cart are sold out or no longer available in the quantity you chose.'

/**
 * A cart that asks for more than is in stock is answered like a rejected discount code: HTTP 200
 * with an `error` field, because a throw would become the plugin's generic 500. The error lists
 * every short line (product, variant, available, requested) so the page can mark them. Nothing
 * has been charged or created at this point. Only ids and counts are returned.
 */
const cartUnavailable = (shortages: StockShortage[]) => ({
  error: JSON.stringify({
    cause: { code: CART_UNAVAILABLE_CODE, items: shortages },
    message: CART_UNAVAILABLE_MESSAGE,
  }),
  message: CART_UNAVAILABLE_MESSAGE,
})

/**
 * Wraps a payment adapter so `initiatePayment` first validates the cart against the
 * database (stock, price, published status, variant ownership), applies a discount code
 * if the customer typed one, adds shipping, and charges the freshly computed total instead
 * of the cart's stored subtotal.
 *
 * Only `initiatePayment` is replaced. `confirmOrder`, webhook endpoints, the transactions
 * group, label and name are the original adapter's, so settlement is untouched.
 *
 * The cart items passed on are the original ones, so the PaymentIntent metadata snapshot
 * and `transactions.items` stay identical, which settlement requires.
 *
 * Discount codes (decision #38):
 * - The code is read from `req.data.discountCode` (the plugin's endpoint drops extra
 *   client fields from `data`). Only the code text is taken from the browser. Amounts
 *   are always computed here from database prices and the stored code definition.
 * - A rejected code returns a clear error and creates no PaymentIntent or transaction.
 * - The breakdown goes into `req.context` so the `transactions` create hook can save
 *   it in the same write that creates the transaction.
 *
 * Shipping (decision #41):
 * - Flat rate, free when the subtotal AFTER the discount reaches the threshold. Both come
 *   from the `site-settings` global, read on the server for every checkout. Nothing about
 *   shipping is taken from the browser.
 * - If the settings are missing or invalid, checkout is blocked (the error is thrown, as
 *   for a blocked cart): nothing is charged and no transaction exists. A shipping price is
 *   never guessed.
 * - The breakdown and the response's `pricing` are returned on every checkout, with or
 *   without a code, so the page can show shipping.
 *
 * When cart validation (other than stock) or the settings fail the error is logged and
 * re-thrown. The plugin's endpoint turns it into a generic 500 "Error initiating payment." (decision #21), and no
 * PaymentIntent or transaction is created.
 */

export const withCheckoutValidation = (adapter: PaymentAdapter): PaymentAdapter => ({
  ...adapter,
  initiatePayment: async (args) => {
    const { data, req } = args

    let subtotal: number

    try {
      ;({ subtotal } = await validateCheckoutCart({
        currency: data.currency,
        items: data.cart?.items,
        payload: req.payload,
      }))
    } catch (error) {
      if (error instanceof CheckoutValidationError) {
        req.payload.logger.warn({
          cartID: data.cart?.id,
          msg: `Checkout blocked: ${error.message}`,
        })
      }

      // Sold out or short on stock: tell the page which lines (decision #50). Every other
      // validation failure is still thrown and stays the generic error (decision #34).
      if (error instanceof CheckoutStockError) {
        return cartUnavailable(error.shortages)
      }

      throw error
    }

    if (subtotal !== data.cart.subtotal) {
      req.payload.logger.warn({
        cartID: data.cart.id,
        cartSubtotal: data.cart.subtotal,
        msg: 'Cart subtotal differs from current database prices; charging the database total',
        subtotal,
      })
    }

    let shippingSettings: ShippingSettings

    try {
      shippingSettings = await getShippingSettings(req.payload)
    } catch (error) {
      //Missing or invalid settings need an admin to fix them, so this is an error, not a 
      //warning. A database failure is rethrown as it is.
      if(error instanceof ShippingSettingsError) {
        req.payload.logger.error({
          cartID: data.cart.id,
          msg: `Checkout blocked: ${error.message}`,
        })
      }

      throw error
    }

    const rawCode: unknown = req.data?.discountCode
    const typedCode = normalizeDiscountCode(rawCode)

    // A code that was sent but is not text (a number, an object...) is refused, never
    // ignored: a client that sent a code must not be silently charged full price.
    // An empty or blank string is just "no code".
    if (
      typedCode === null &&
      rawCode !== undefined &&
      rawCode !== null &&
      typeof rawCode !== 'string'
    ) {
      req.payload.logger.warn({
        cartID: data.cart.id,
        msg: 'Discount code rejected: invalid_input',
      })

      return discountRejected()
    }

    let discountCode: null | string = null
    let discountTotal = 0
    let shippingTotal: number

    if (typedCode !== null) {
      // Real failures (for example the database being down) are thrown, not reported
      // as "code not found". Nothing has been charged yet, so a throw is safe.
      const record = await findDiscountCode(req.payload, rawCode)

      //Shipping is decided inside the evaluation, on the subtotal after the discount.
      const result = record
        ? evaluateDiscountCode({ record, shippingSettings, subtotal })
        : ({ ok: false, reason: 'not_found' } as const)

      if (!result.ok) {
        req.payload.logger.warn({
          cartID: data.cart.id,
          code: typedCode.slice(0, 64),
          msg: `Discount code rejected: ${result.reason}`,
        })

        return discountRejected()
      }

      discountCode = result.code
      discountTotal = result.discountTotal
      shippingTotal = result.shippingTotal
    } else {
      const shipping = calculateShipping({ discountedSubtotal: subtotal, settings: shippingSettings })

      //Cannot happpen with a validated cart and validated settings. Blocking is 
      //safe answer if it ever does: nothing has been charged.
      if(!shipping.ok) {
        req.payload.logger.error({
          cartID: data.cart.id,
          msg: `Checkout blocked: shipping could not be calculated (${shipping.reason})`,
        })

        throw new Error('Shipping could not be calculated.')
      }
      
      shippingTotal = shipping.shippingTotal
    }

    const breakdown = buildPricingBreakdown({
      discountCode,
      discountTotal,
      shippingTotal,
      subtotal,
    })

    // Read by the `transactions` create hook (applyPricingBreakdown) through the same `req`.
    req.context = { ...req.context, [PRICING_CONTEXT_KEY]: breakdown }

    const response = await adapter.initiatePayment({
      ...args,
      data: { ...data, cart: { ...data.cart, subtotal: breakdown.total } },
    })

    // The page shows shipping (and the dicount, when there is one) from this.
    return { ...response, pricing: breakdown } 
  },
})