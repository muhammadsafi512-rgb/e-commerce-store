import type { OrderBreakdown } from '@/pricing/orderSummary'

import { Price } from '@/components/Price'

type Props = {
  breakdown: OrderBreakdown
  currencyCode?: string
}

/**
 * Subtotal, discount, shipping and total of an order. Same rows as the checkout page.
 * The numbers were saved on the order at settlement; nothing here is recalculated from
 * today's prices or settings.
 */
export const OrderPriceSummary: React.FC<Props> = ({ breakdown, currencyCode }) => {
  const { discountCode, discountTotal, shippingTotal, subtotal, total } = breakdown

  return (
    <div className="flex flex-col gap-2 sm:ml-auto sm:w-full sm:max-w-sm">
      <div className="flex justify-between items-center gap-2">
        <span>Subtotal</span>
        <Price as="span" amount={subtotal} currencyCode={currencyCode} />
      </div>

      {(discountCode || discountTotal > 0) && (
        <div className="flex justify-between items-center gap-2">
          <span>Discount{discountCode ? ` (${discountCode})` : ''}</span>
          <span className="flex items-center">
            <span>-</span>
            <Price as="span" amount={discountTotal} currencyCode={currencyCode} />
          </span>
        </div>
      )}

      <div className="flex justify-between items-center gap-2">
        <span>Shipping</span>
        {shippingTotal === 0 ? (
          <span>Free</span>
        ) : (
          <Price as="span" amount={shippingTotal} currencyCode={currencyCode} />
        )}
      </div>

      <hr />

      <div className="flex justify-between items-center gap-2">
        <span className="uppercase">Total</span>
        <Price as="span" className="text-xl font-medium" amount={total} currencyCode={currencyCode} />
      </div>
    </div>
  )
}   