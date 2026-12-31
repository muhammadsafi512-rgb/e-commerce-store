'use client'

import type { Media as MediaType, Product } from '@/payload-types'

import { Media } from '@/components/Media'
import { cn } from '@/utilities/cn'
import { galleryFor } from '@/utilities/productPage'
import React, { useState } from 'react'

import { useSelectedVariant } from './useSelectedVariant'

type Item = NonNullable<Product['gallery']>[number] & { image: MediaType }

export function Gallery({ product }: { product: Product }) {
  const { selected } = useSelectedVariant(product)
  const gallery = (product.gallery ?? []).filter((item): item is Item => typeof item.image === 'object')
  const items = galleryFor(gallery, selected)

  // A new variant starts at its first picture again.
  return <Pictures items={items} key={selected?.id ?? 'product'} />
}

function Pictures({ items }: { items: Item[] }) {
  const [current, setCurrent] = useState(0)
  const active = items[current] ?? items[0]

  if (!active) return <div className="aspect-square bg-card" />

  return (
    <div className="flex flex-col gap-3 md:flex-row-reverse md:items-start md:gap-4">
      <div className="relative aspect-square w-full overflow-hidden bg-card md:flex-1">
        <Media
          fill
          htmlElement={null}
          imgClassName="object-cover"
          priority
          resource={active.image}
          size="(max-width: 1024px) 100vw, 55vw"
        />
      </div>

      {items.length > 1 ? (
        <ul className="flex gap-3 overflow-x-auto p-1 md:w-24 md:flex-none md:flex-col md:overflow-visible md:p-0">
          {items.map((item, index) => (
            <li className="w-20 flex-none md:w-full" key={`${item.image.id}-${index}`}>
              <button
                aria-current={item === active}
                aria-label={`Show picture ${index + 1} of ${items.length}`}
                className={cn(
                  'relative block aspect-square w-full cursor-pointer overflow-hidden border bg-card',
                  item === active ? 'border-foreground' : 'border-transparent',
                )}
                onClick={() => setCurrent(index)}
                type="button"
              >
                <Media fill htmlElement={null} imgClassName="object-cover" resource={item.image} size="96px" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  )
}