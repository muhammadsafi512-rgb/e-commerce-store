import type { Product } from '@/payload-types'
import type { Metadata } from 'next'

import { ProductCard } from '@/components/ProductCard'
import { ShopSortSelect } from '@/components/ShopSortSelect'
import { Button } from '@/components/ui/button'
import { buildShopWhere, MAX_SEARCH_LENGTH, searchTerm } from '@/utilities/buildShopWhere'
import { cn } from '@/utilities/cn'
import { parseCategoryID, parseSort, shopHref, sortByCardPrice } from '@/utilities/shopListing'
import configPromise from '@payload-config'
import { SearchIcon } from 'lucide-react'
import Form from 'next/form'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

export const metadata: Metadata = {
  description: 'Stoneware mugs, bowls, plates and vases, made in small batches.',
  title: 'Shop',
}

// The demo catalog is small, so there is no pagination. Payload's default would stop at 10.
const MAX_PRODUCTS = 100

type SearchParams = { [key: string]: string | string[] | undefined }

type Props = {
  searchParams: Promise<SearchParams>
}

export default async function ShopPage({ searchParams }: Props) {
  const params = await searchParams
  const q = searchTerm(params.q)
  const sort = parseSort(params.sort)
  const category = parseCategoryID(params.category)
  const where = buildShopWhere({ category, q })

  const payload = await getPayload({ config: configPromise })

  const [found, categories] = await Promise.all([
    payload.find({
      collection: 'products',
      depth: 1,
      draft: false,
      limit: MAX_PRODUCTS,
      overrideAccess: false,
      populate: { variants: { inventory: true, priceInUSD: true } },
      select: {
        categories: true,
        enableVariants: true,
        gallery: true,
        inventory: true,
        priceInUSD: true,
        slug: true,
        title: true,
        variants: true,
      },
      sort: sort === '-createdAt' ? '-createdAt' : 'title',
      ...(where ? { where } : {}),
    }),
    payload.find({
      collection: 'categories',
      depth: 0,
      limit: 50,
      overrideAccess: false,
      sort: 'title',
    }),
  ])

  const products = sortByCardPrice(found.docs as Partial<Product>[], sort)
  const active = categories.docs.find((c) => String(c.id) === category)
  const heading = q ? 'Search' : (active?.title ?? 'All products')
  const count = `${products.length} ${products.length === 1 ? 'product' : 'products'}`

  const tabs = [
    { id: '', title: 'All' },
    ...categories.docs.map((c) => ({ id: String(c.id), title: c.title })),
  ]

  return (
    <div className="container pb-24 pt-12 md:pt-16">
      <div className="flex flex-col gap-6 md:flex-row md:items-end md:justify-between">
        <div className="flex flex-col gap-2">
          <h1 className="text-4xl font-light md:text-5xl">{heading}</h1>
          <p aria-live="polite" className="text-muted-foreground">
            {q ? (
              <>
                {count} for <span className="text-foreground">&quot;{q}&quot;</span>
              </>
            ) : (
              count
            )}
          </p>
        </div>

        <Form action="/shop" className="relative w-full md:max-w-xs" role="search">
          {category ? <input name="category" type="hidden" value={category} /> : null}
          {sort ? <input name="sort" type="hidden" value={sort} /> : null}
          <input
            aria-label="Search products"
            autoComplete="off"
            className="h-10 w-full border-b border-foreground bg-transparent pr-10 text-sm placeholder:text-muted-foreground"
            defaultValue={q}
            key={q}
            maxLength={MAX_SEARCH_LENGTH}
            name="q"
            placeholder="Search products"
            type="search"
          />
          <button
            aria-label="Search"
            className="absolute right-0 top-0 flex h-10 w-10 items-center justify-end"
            type="submit"
          >
            <SearchIcon className="h-4.5 w-4.5" strokeWidth={1.5} />
          </button>
        </Form>
      </div>

      <div className="mt-10 flex flex-col gap-4 border-b md:flex-row md:items-center md:justify-between">
        <nav aria-label="Categories" className="overflow-x-auto">
          <ul className="flex gap-7 whitespace-nowrap">
            {tabs.map((tab) => {
              const current = tab.id === category

              return (
                <li key={tab.id || 'all'}>
                  <Link
                    aria-current={current ? 'page' : undefined}
                    className={cn(
                      'font-heading block border-b border-transparent py-3 text-[13px] font-medium uppercase tracking-[0.12em]',
                      current
                        ? 'border-foreground'
                        : 'text-muted-foreground hover:text-foreground',
                    )}
                    href={shopHref({ category: tab.id, q, sort })}
                    scroll={false}
                  >
                    {tab.title}
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        <div className="pb-2">
          <ShopSortSelect category={category} q={q} sort={sort} />
        </div>
      </div>

      {products.length ? (
        <ul className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-6 lg:gap-y-12">
          {products.map((product) => (
            <li key={product.slug}>
              <ProductCard product={product} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-5 py-24 text-center">
          <p className="text-muted-foreground">
            {q ? 'Nothing matches that search.' : 'There is nothing here yet.'}
          </p>
          <Button asChild variant="outline">
            <Link href="/shop">See all products</Link>
          </Button>
        </div>
      )}
    </div>
  )
}