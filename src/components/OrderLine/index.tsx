import type { Media as MediaType } from '@/payload-types'
import type { OrderSummaryLine } from '@/pricing/orderSummary'

import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import Link from 'next/link'

type Props = {
  line: OrderSummaryLine
  currencyCode?: string
}

/**
 * One line of an order. Text and prices come from the snapshot saved when the order was
 * created (see `buildOrderSummary`). The live product is used only for the link and picture,
 * so editing or deleting a product does not change an old order.
 */
export const OrderLine: React.FC<Props> = ({ line, currencyCode }) => {
  const { lineTotal, product, quantity, sku, title, unitPrice, variant, variantTitle } = line

  if (!title) {
    return <p className="text-muted-foreground">This item is no longer available.</p>
  }

  const metaImage =
    product?.meta?.image && typeof product.meta.image !== 'string' ? product.meta.image : undefined

  const firstGalleryImage =
    product && typeof product.gallery?.[0]?.image !== 'string'
      ? product.gallery?.[0]?.image
      : undefined

  let image: MediaType | number | string | null | undefined = firstGalleryImage || metaImage

  if (product && variant) {
    const imageVariant = product.gallery?.find((item) => {
      if (!item.variantOption) return false
      const variantOptionID =
        typeof item.variantOption === 'object' ? item.variantOption.id : item.variantOption

      return variant.options?.some((option) =>
        typeof option === 'object' ? option.id === variantOptionID : option === variantOptionID,
      )
    })

    if (imageVariant && typeof imageVariant.image !== 'string') {
      image = imageVariant.image
    }
  }

  const href = product?.slug
    ? `/products/${product.slug}${variant ? `?variant=${variant.id}` : ''}`
    : null

  return (
    <div className="flex items-start gap-4">
      <div className="relative size-20 shrink-0 overflow-hidden bg-card">
        {image && typeof image === 'object' && (
          <Media className="" fill imgClassName="object-cover" resource={image} />
        )}
      </div>

      <div className="flex min-w-0 grow items-start justify-between gap-4">
        <div className="flex flex-col gap-1">
          <p className="leading-tight">{href ? <Link href={href}>{title}</Link> : title}</p>
          {variantTitle && <p className="text-sm text-muted-foreground">{variantTitle}</p>}
          {sku && <p className="text-xs text-muted-foreground">SKU {sku}</p>}
          <p className="text-sm text-muted-foreground">
            {quantity !== null ? `Qty ${quantity}` : null}
            {quantity !== null && quantity > 1 && unitPrice !== null && (
              <span>
                {' · '}
                <Price as="span" amount={unitPrice} currencyCode={currencyCode} /> each
              </span>
            )}
          </p>
        </div>

        {lineTotal !== null && (
          <Price
            as="span"
            className="text-sm font-medium"
            amount={lineTotal}
            currencyCode={currencyCode}
          />
        )}
      </div>
    </div>
  )
}