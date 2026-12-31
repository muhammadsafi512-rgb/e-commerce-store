'use client'

import type { Product, Variant } from '@/payload-types'

import { Button } from '@/components/ui/button'
import { quantityInCart } from '@/utilities/productPage'
import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import { MinusIcon, PlusIcon } from 'lucide-react'
import React, { useEffect, useState } from 'react'
import { toast } from 'sonner'

type Props = {
  /** How many more of this item can be added. Null when stock is not tracked. */
  canAdd: null | number
  product: Product
  variant?: Variant
}

const stepButton =
  'flex h-full w-11 cursor-pointer items-center justify-center disabled:cursor-default disabled:opacity-30'

/**
 * The limit here only helps the shopper. The server does not check stock when an item is added;
 * checkout does, before any payment (decision #34).
 */
export function AddToCart({ canAdd, product, variant }: Props) {
  const { addItem, cart, isLoading } = useCart()
  const [wanted, setWanted] = useState(1)
  const [sent, setSent] = useState<null | { before: number; quantity: number }>(null)
  const inCart = quantityInCart(cart?.items, product.id, variant?.id)

  // `addItem` catches its own errors and resolves either way, so the only proof that the item
  // was added is that the cart now holds more of it.
  useEffect(() => {
    if (!sent) return

    if (inCart > sent.before) {
      setWanted(1)
      toast.success(
        sent.quantity === 1 ? 'Item added to cart.' : `${sent.quantity} items added to cart.`,
      )
    } else {
      toast.error('Could not add to your cart. Please try again.')
    }

    setSent(null)
  }, [inCart, sent])

  const max = canAdd ?? Number.MAX_SAFE_INTEGER
  const quantity = Math.max(1, Math.min(wanted, max))
  // A product with variants needs one; a missing price cannot be sold.
  const price = variant ? variant.priceInUSD : product.priceInUSD
  const blocked = max < 1 || (product.enableVariants && !variant) || typeof price !== 'number'

  const add = () => {
    const before = inCart

    void addItem({ product: product.id, variant: variant?.id }, quantity).then(() =>
      setSent({ before, quantity }),
    )
  }

  return (
    <div className="flex gap-3">
      <div className="flex h-13 flex-none items-center border" role="group" aria-label="Quantity">
        <button
          aria-label="Decrease quantity"
          className={stepButton}
          disabled={blocked || quantity <= 1}
          onClick={() => setWanted(quantity - 1)}
          type="button"
        >
          <MinusIcon className="size-4" strokeWidth={1.5} />
        </button>
        <span aria-live="polite" className="w-8 text-center text-sm tabular-nums">
          {quantity}
        </span>
        <button
          aria-label="Increase quantity"
          className={stepButton}
          disabled={blocked || quantity >= max}
          onClick={() => setWanted(quantity + 1)}
          type="button"
        >
          <PlusIcon className="size-4" strokeWidth={1.5} />
        </button>
      </div>

      <Button className="h-13 flex-1" disabled={blocked || isLoading} onClick={add} type="button">
        Add to cart
      </Button>
    </div>
  )
}