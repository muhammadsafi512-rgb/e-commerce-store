'use client'

import { SHOP_SORTS, shopHref, type ShopSort } from '@/utilities/shopListing'
import { ChevronDownIcon } from 'lucide-react'
import { useRouter } from 'next/navigation'
import React from 'react'

type Props = {
  category: string
  q: string
  sort: ShopSort
}

export function ShopSortSelect({ category, q, sort }: Props) {
  const router = useRouter()

  return (
    <label className="flex items-center gap-3">
      <span className="font-heading text-[13px] font-medium uppercase tracking-[0.12em] text-muted-foreground">
        Sort
      </span>
      <span className="relative">
        <select
          className="h-10 appearance-none border-b border-foreground bg-transparent pr-7 text-sm"
          onChange={(event) =>
            router.push(shopHref({ category, q, sort: event.target.value }), { scroll: false })
          }
          value={sort}
        >
          {SHOP_SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <ChevronDownIcon
          aria-hidden
          className="pointer-events-none absolute right-0 top-3 h-4 w-4"
          strokeWidth={1.5}
        />
      </span>
    </label>
  )
}