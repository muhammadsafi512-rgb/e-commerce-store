'use client'

import type { CartItem } from '@/components/Cart'

import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import React from 'react'

export function DeleteItemButton({ item }: { item: CartItem }) {
  const { isLoading, removeItem } = useCart()
  const itemId = item.id

  return (
    <button
      aria-label="Remove cart item"
      className="cursor-pointer text-xs text-muted-foreground underline underline-offset-4 hover:text-foreground disabled:cursor-default disabled:opacity-50"
      disabled={!itemId || isLoading}
      onClick={() => {
        if (itemId) void removeItem(itemId)
      }}
      type="button"
    >
      Remove
    </button>
  )
}