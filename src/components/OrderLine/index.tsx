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
    return <p className="text-primary/50">This item is no longer available.</p>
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
    <div className="flex items-center gap-4">
      <div className="flex items-stretch justify-stretch h-20 w-20 p-2 rounded-lg border shrink-0">
        <div className="relative w-full h-full">
          {image && typeof image === 'object' && (
            <Media className="" fill imgClassName="rounded-lg object-cover" resource={image} />
          )}
        </div>
      </div>

      <div className="flex grow justify-between items-center gap-4">
        <div className="flex flex-col gap-1">
          <p className="font-medium text-lg">{href ? <Link href={href}>{title}</Link> : title}</p>
          {variantTitle && (
            <p className="text-sm font-mono text-primary/50 tracking-widest">{variantTitle}</p>
          )}
          {sku && <p className="text-xs font-mono text-primary/50 tracking-widest">SKU {sku}</p>}
          <p className="text-sm">
            {quantity !== null ? `x${quantity}` : null}
            {quantity !== null && quantity > 1 && unitPrice !== null && (
              <span className="text-primary/50">
                {' · '}
                <Price as="span" amount={unitPrice} currencyCode={currencyCode} /> each
              </span>
            )}
          </p>
        </div>

        {lineTotal !== null && (
          <div className="text-right">
            <Price className="font-medium text-lg" amount={lineTotal} currencyCode={currencyCode} />
          </div>
        )}
      </div>
    </div>
  )
}