'use client'

import type { Product, Variant } from '@/payload-types'

import { FreeShippingNotice } from '@/components/FreeShippingNotice'
import { Price } from '@/components/Price'
import { StockNotice } from '@/components/StockNotice'
import { Button } from '@/components/ui/button'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '@/components/ui/sheet'
import { cartAvailability, hasStockProblem } from '@/pricing/cartAvailability'
import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import Image from 'next/image'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React, { useEffect, useMemo, useState } from 'react'

import { DeleteItemButton } from './DeleteItemButton'
import { EditItemQuantityButton } from './EditItemQuantityButton'
import { OpenCartButton } from './OpenCart'

type GalleryItem = NonNullable<Product['gallery']>[number]
type VariantOptionRef = NonNullable<Variant['options']>[number]

/** The picture linked to the variant's option, otherwise the product's first one. */
const lineImage = (product: Product, variant: undefined | Variant) => {
  const optionIDs = (variant?.options ?? []).map((o: VariantOptionRef) =>
    typeof o === 'object' ? o.id : o,
  )
  const match = product.gallery?.find((item: GalleryItem) => {
    const option = item.variantOption
    const id = typeof option === 'object' ? option?.id : option

    return id != null && optionIDs.includes(id)
  })
  const image = match?.image ?? product.gallery?.[0]?.image ?? product.meta?.image

  return image && typeof image === 'object' ? image : undefined
}

export function CartModal() {
  const { cart, refreshCart } = useCart()
  const [isOpen, setIsOpen] = useState(false)

  const pathname = usePathname()

  useEffect(() => {
    // Close the cart modal when the pathname changes.
    setIsOpen(false)
  }, [pathname])

  const onOpenChange = (open: boolean) => {
    setIsOpen(open)
    // Stock may have changed since the cart was loaded.
    if (open) void refreshCart()
  }

  const close = () => setIsOpen(false)

  // Which lines are sold out or short on stock, from the inventory loaded with the cart.
  // Display only: the server checks stock again at checkout (decision #50).
  const availability = useMemo(() => cartAvailability(cart?.items), [cart?.items])
  const blocked = hasStockProblem(availability)

  const totalQuantity = useMemo(() => {
    if (!cart || !cart.items || !cart.items.length) return undefined
    return cart.items.reduce((quantity, item) => (item.quantity || 0) + quantity, 0)
  }, [cart])

  return (
    <Sheet onOpenChange={onOpenChange} open={isOpen}>
      <SheetTrigger asChild>
        <OpenCartButton quantity={totalQuantity} />
      </SheetTrigger>

      <SheetContent className="w-full gap-0 overflow-y-auto sm:max-w-md">
        <SheetHeader className="border-b px-5 py-4">
          <SheetTitle className="font-heading text-[13px] font-medium uppercase tracking-[0.12em]">
            Your cart{totalQuantity ? ` (${totalQuantity})` : ''}
          </SheetTitle>
          <SheetDescription className="sr-only">
            The items in your cart and their subtotal.
          </SheetDescription>
        </SheetHeader>

        {!cart?.items?.length ? (
          <div className="flex flex-col items-center gap-5 px-5 py-16 text-center">
            <p className="text-2xl font-light">Your cart is empty.</p>
            <Button asChild>
              <Link href="/shop" onClick={close}>
                See products
              </Link>
            </Button>
          </div>
        ) : (
          <>
            <ul className="min-h-48 flex-1 overflow-y-auto px-5">
              {cart.items.map((item, i) => {
                const product = item.product

                if (typeof product !== 'object' || !product?.slug) {
                  return <React.Fragment key={item.id ?? i} />
                }

                const variant = typeof item.variant === 'object' ? (item.variant ?? undefined) : undefined
                const image = lineImage(product, variant)
                const price = variant ? variant.priceInUSD : product.priceInUSD
                const quantity = item.quantity ?? 0
                const href = `/products/${product.slug}${variant ? `?variant=${variant.id}` : ''}`
                const options = (variant?.options ?? [])
                  .map((o: VariantOptionRef) => (typeof o === 'object' ? o.label : null))
                  .filter(Boolean)
                  .join(', ')

                return (
                  <li className="flex gap-4 border-b py-5 last:border-b-0" key={item.id ?? i}>
                    <Link
                      aria-hidden
                      className="relative size-24 flex-none overflow-hidden bg-card"
                      href={href}
                      onClick={close}
                      tabIndex={-1}
                    >
                      {image?.url ? (
                        <Image alt="" className="object-cover" fill sizes="96px" src={image.url} />
                      ) : null}
                    </Link>

                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <div className="flex items-start justify-between gap-3">
                        <Link className="leading-tight" href={href} onClick={close}>
                          {product.title}
                        </Link>
                        {typeof price === 'number' ? (
                          <Price amount={price * quantity} as="span" className="text-sm font-medium" />
                        ) : null}
                      </div>

                      {options ? <p className="text-sm text-muted-foreground">{options}</p> : null}
                      {typeof price === 'number' && quantity > 1 ? (
                        <p className="text-xs text-muted-foreground">
                          <Price amount={price} as="span" /> each
                        </p>
                      ) : null}
                      <StockNotice availability={availability[i]} />

                      <div className="mt-2 flex items-center justify-between">
                        <div
                          aria-label={`Quantity of ${product.title}`}
                          className="flex h-9 items-center border"
                          role="group"
                        >
                          <EditItemQuantityButton item={item} type="minus" />
                          <span className="w-8 text-center text-sm tabular-nums">{quantity}</span>
                          <EditItemQuantityButton item={item} type="plus" />
                        </div>
                        <DeleteItemButton item={item} />
                      </div>
                    </div>
                  </li>
                )
              })}
            </ul>

            <div className="border-t p-5">
              <FreeShippingNotice className="mb-4 bg-card p-4" subtotal={cart.subtotal} />

              {typeof cart.subtotal === 'number' ? (
                <div className="mb-1 flex items-center justify-between">
                  <span>Subtotal</span>
                  <Price amount={cart.subtotal} as="span" className="text-lg font-medium" />
                </div>
              ) : null}
              <p className="mb-4 text-xs text-muted-foreground">
                Discount codes and shipping are applied at checkout.
              </p>

              {blocked ? (
                <>
                  <p className="mb-3 text-sm font-medium text-error" role="status">
                    Some items are sold out or short on stock. Update your cart to check out.
                  </p>
                  <Button className="w-full" disabled>
                    Checkout
                  </Button>
                </>
              ) : (
                <Button asChild className="w-full">
                  <Link href="/checkout" onClick={close}>
                    Checkout
                  </Link>
                </Button>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  )
}