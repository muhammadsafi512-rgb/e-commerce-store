'use client'

import type { Product, Variant } from '@/payload-types'

import { selectVariant } from '@/utilities/productPage'
import { useSearchParams } from 'next/navigation'
import { useMemo } from 'react'

/** The variants of a product and the one the page is showing (from `?variant=`). */
export const useSelectedVariant = (product: Product) => {
  const searchParams = useSearchParams()
  const requested = searchParams.get('variant')

  return useMemo(() => {
    const variants = product.enableVariants
      ? (product.variants?.docs ?? []).filter((v): v is Variant => typeof v === 'object')
      : []

    return { selected: selectVariant(variants, requested, product.gallery ?? []), variants }
  }, [product, requested])
}