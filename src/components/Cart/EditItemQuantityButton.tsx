'use client'

import { CartItem } from '@/components/Cart'
import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import { MinusIcon, PlusIcon } from 'lucide-react'
import React, { useMemo } from 'react'

export function EditItemQuantityButton({ type, item }: { item: CartItem; type: 'minus' | 'plus' }) {
  const { decrementItem, incrementItem, isLoading } = useCart()

  const disabled = useMemo(() => {
    if (!item.id) return true

    const target =
      item.variant && typeof item.variant === 'object'
        ? item.variant
        : item.product && typeof item.product === 'object'
          ? item.product
          : null

    if (
      target &&
      typeof target === 'object' &&
      target.inventory !== undefined &&
      target.inventory !== null
    ) {
      if (type === 'plus' && item.quantity !== undefined && item.quantity !== null) {
        return item.quantity >= target.inventory
      }
    }

    return false
  }, [item, type])

  return (
    <button
      aria-label={type === 'plus' ? 'Increase item quantity' : 'Reduce item quantity'}
      className="flex h-full w-9 cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-30"
      disabled={disabled || isLoading}
      onClick={() => {
        if (!item.id) return

        if (type === 'plus') {
          void incrementItem(item.id)
        } else {
          void decrementItem(item.id)
        }
      }}
      type="button"
    >
      {type === 'plus' ? (
        <PlusIcon className="size-3.5" strokeWidth={1.5} />
      ) : (
        <MinusIcon className="size-3.5" strokeWidth={1.5} />
      )}
    </button>
  )
}