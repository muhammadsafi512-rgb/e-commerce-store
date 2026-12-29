import type { Media as MediaType, Product } from '@/payload-types'

import { Media } from '@/components/Media'
import { Price } from '@/components/Price'
import { cn } from '@/utilities/cn'
import { productCardInfo } from '@/utilities/productCard'
import Link from 'next/link'
import React from 'react'

export const productImage = (product: Partial<Product>): MediaType | null => {
  const image = product.gallery?.[0]?.image

  return image && typeof image === 'object' ? image : null
}

export function ProductCard({ product }: { product: Partial<Product> }) {
  const image = productImage(product)
  const { badge, from, price } = productCardInfo(product)

  return (
    <Link className="group block" href={`/products/${product.slug}`}>
      <div className="relative aspect-square overflow-hidden bg-card">
        {image ? (
          <Media
            fill
            htmlElement={null}
            imgClassName="object-cover transition duration-300 group-hover:scale-[1.02]"
            resource={image}
            size="(max-width: 640px) 50vw, 25vw"
          />
        ) : null}

        {badge ? (
          <span
            className={cn(
              'font-heading absolute left-3 top-3 px-2 py-1 text-[11px] font-medium uppercase tracking-[0.12em]',
              badge.kind === 'sold_out'
                ? 'border border-foreground bg-background'
                : 'bg-primary text-primary-foreground',
            )}
          >
            {badge.kind === 'sold_out' ? 'Sold out' : `Only ${badge.left} left`}
          </span>
        ) : null}
      </div>

      <div className="mt-3 flex flex-col gap-1 text-[15px] sm:flex-row sm:items-start sm:justify-between sm:gap-3">
        <span>{product.title}</span>
        {price !== null ? (
          <span className="shrink-0 font-medium">
            {from ? <span className="font-normal text-muted-foreground">From </span> : null}
            <Price amount={price} as="span" />
          </span>
        ) : null}
      </div>
    </Link>
  )
}