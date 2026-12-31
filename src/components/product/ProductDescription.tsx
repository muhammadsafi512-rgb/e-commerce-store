'use client'
import type { Category, Product } from '@/payload-types'

import { AddToCart } from '@/components/Cart/AddToCart'
import { FreeShippingNotice } from '@/components/FreeShippingNotice'
import { Price } from '@/components/Price'
import { RichText } from '@/components/RichText'
import { ProductDetails } from '@/components/product/ProductDetails'
import { StockIndicator } from '@/components/product/StockIndicator'
import { availability, optionGroups, quantityInCart } from '@/utilities/productPage'
import { useCart } from '@payloadcms/plugin-ecommerce/client/react'
import Link from 'next/link'
import React from 'react'

import { VariantSelector } from './VariantSelector'
import { useSelectedVariant } from './useSelectedVariant'

export function ProductDescription({ product }: { product: Product }) {
  const { cart } = useCart()
  const { selected, variants } = useSelectedVariant(product)

  const category = product.categories?.find((c): c is Category => typeof c === 'object')
  const price = selected ? selected.priceInUSD : product.priceInUSD
  // With variants switched on but none available, the product's own stock means nothing.
  const inventory = product.enableVariants ? (selected ? selected.inventory : 0) : product.inventory
  const stock = availability(inventory, quantityInCart(cart?.items, product.id, selected?.id))

  const rows = [
    ...(category ? [{ label: 'Category', value: category.title }] : []),
    ...optionGroups(product.variantTypes, variants, selected).flatMap((group) => {
      const chosen = group.choices.find((c) => c.selected)

      return chosen ? [{ label: group.label, value: chosen.label }] : []
    }),
    ...(selected?.sku ? [{ label: 'SKU', value: selected.sku }] : []),
  ]

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-4">
        {category ? (
          <Link
            className="font-heading self-start text-[13px] font-medium uppercase tracking-[0.12em] text-brand"
            href={`/shop?category=${category.id}`}
          >
            {category.title}
          </Link>
        ) : null}
        <h1 className="text-4xl font-light leading-tight md:text-5xl">{product.title}</h1>
        {typeof price === 'number' ? <Price amount={price} className="text-2xl" /> : null}
      </div>

      {product.description ? (
        <RichText
          className="text-muted-foreground"
          data={product.description}
          enableGutter={false}
          enableProse={false}
        />
      ) : null}

      <VariantSelector product={product} />

      <StockIndicator stock={stock} />

      {/* The key resets the quantity when another variant is picked. */}
      <AddToCart
        canAdd={stock.canAdd}
        key={selected?.id ?? 'product'}
        product={product}
        variant={selected}
      />

      <FreeShippingNotice className="bg-card p-5" subtotal={cart?.subtotal ?? 0} />

      <ProductDetails rows={rows} />
    </div>
  )
}