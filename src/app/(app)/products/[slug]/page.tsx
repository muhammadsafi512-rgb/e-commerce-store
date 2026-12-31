import type { Category, Media, Product } from '@/payload-types'
import type { Metadata } from 'next'

import { RenderBlocks } from '@/blocks/RenderBlocks'
import { ProductCard } from '@/components/ProductCard'
import { Gallery } from '@/components/product/Gallery'
import { ProductDescription } from '@/components/product/ProductDescription'
import configPromise from '@payload-config'
import { draftMode } from 'next/headers'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { getPayload } from 'payload'
import React, { Suspense, cache } from 'react'

type Args = {
  params: Promise<{
    slug: string
  }>
}

export async function generateMetadata({ params }: Args): Promise<Metadata> {
  const { slug } = await params
  const product = await queryProductBySlug(slug)

  if (!product) return notFound()

  const gallery = product.gallery?.filter((item) => typeof item.image === 'object') || []

  const metaImage = typeof product.meta?.image === 'object' ? product.meta?.image : undefined
  const canIndex = product._status === 'published'

  const seoImage = metaImage || (gallery.length ? (gallery[0]?.image as Media) : undefined)

  return {
    description: product.meta?.description || '',
    openGraph: seoImage?.url
      ? {
          images: [
            {
              alt: seoImage?.alt,
              height: seoImage.height!,
              url: seoImage?.url,
              width: seoImage.width!,
            },
          ],
        }
      : null,
    robots: {
      follow: canIndex,
      googleBot: {
        follow: canIndex,
        index: canIndex,
      },
      index: canIndex,
    },
    title: product.meta?.title || product.title,
  }
}

export default async function ProductPage({ params }: Args) {
  const { slug } = await params
  const product = await queryProductBySlug(slug)

  if (!product) return notFound()

  const category = product.categories?.find((c): c is Category => typeof c === 'object')
  const related = await queryRelated(product, category)

  return (
    <React.Fragment>
      <script
        dangerouslySetInnerHTML={{ __html: productJsonLd(product) }}
        type="application/ld+json"
      />

      <div className="container pb-20 pt-6">
        <nav aria-label="Breadcrumb" className="mb-6 text-sm text-muted-foreground">
          <ol className="flex flex-wrap gap-1.5">
            <li>
              <Link className="hover:text-foreground" href="/shop">
                All Products
              </Link>
            </li>
            {category ? (
              <li>
                <span aria-hidden>/ </span>
                <Link className="hover:text-foreground" href={`/shop?category=${category.id}`}>
                  {category.title}
                </Link>
              </li>
            ) : null}
            <li aria-current="page">
              <span aria-hidden>/ </span>
              {product.title}
            </li>
          </ol>
        </nav>

        <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_27.5rem] xl:gap-16">
          <Suspense fallback={<div className="aspect-square bg-card" />}>
            <Gallery product={product} />
          </Suspense>

          <Suspense fallback={null}>
            <ProductDescription product={product} />
          </Suspense>
        </div>
      </div>

      {product.layout?.length ? <RenderBlocks blocks={product.layout} /> : null}

      {related.length ? (
        <section className="container pb-24">
          <h2 className="mb-8 text-3xl font-light md:text-4xl">You may also like</h2>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
            {related.map((item) => (
              <li key={item.slug}>
                <ProductCard product={item} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}
    </React.Fragment>
  )
}

/** Structured data for search engines. Prices are in dollars there, not cents. */
function productJsonLd(product: Product): string {
  const variants = product.enableVariants
    ? (product.variants?.docs ?? []).filter((v) => typeof v === 'object')
    : []
  const sellable = product.enableVariants ? variants : [product]
  const prices = sellable.map((s) => s.priceInUSD).filter((n): n is number => typeof n === 'number')
  const inStock = sellable.some((s) => typeof s.inventory !== 'number' || s.inventory > 0)
  const image = typeof product.meta?.image === 'object' ? product.meta?.image?.url : undefined

  const data = {
    '@context': 'https://schema.org',
    '@type': 'Product',
    description: product.meta?.description || undefined,
    image: image ? `${process.env.NEXT_PUBLIC_SERVER_URL}${image}` : undefined,
    name: product.title,
    offers: prices.length
      ? {
          '@type': 'AggregateOffer',
          availability: inStock ? 'https://schema.org/InStock' : 'https://schema.org/OutOfStock',
          highPrice: (Math.max(...prices) / 100).toFixed(2),
          lowPrice: (Math.min(...prices) / 100).toFixed(2),
          priceCurrency: 'USD',
        }
      : undefined,
  }

  // Escaped so that text typed in the admin cannot close the script tag.
  return JSON.stringify(data).replace(/</g, '\\u003c')
}

/** Related products chosen in the admin, otherwise others from the same category. */
async function queryRelated(product: Product, category?: Category): Promise<Partial<Product>[]> {
  const chosen = (product.relatedProducts ?? []).map((p) => (typeof p === 'object' ? p.id : p))

  if (!chosen.length && !category) return []

  const payload = await getPayload({ config: configPromise })

  const result = await payload.find({
    collection: 'products',
    depth: 1,
    draft: false,
    limit: 4,
    overrideAccess: false,
    populate: { variants: { inventory: true, priceInUSD: true } },
    select: {
      enableVariants: true,
      gallery: true,
      inventory: true,
      priceInUSD: true,
      slug: true,
      title: true,
      variants: true,
    },
    where: {
      and: [
        { _status: { equals: 'published' } },
        { id: { not_equals: product.id } },
        chosen.length ? { id: { in: chosen } } : { categories: { contains: category!.id } },
      ],
    },
  })

  return result.docs as Partial<Product>[]
}

const queryProductBySlug = cache(async (slug: string) => {
  const { isEnabled: draft } = await draftMode()

  const payload = await getPayload({ config: configPromise })

  const result = await payload.find({
    collection: 'products',
    depth: 3,
    draft,
    // A join returns 10 documents unless told otherwise.
    joins: { variants: { limit: 100 } },
    limit: 1,
    overrideAccess: draft,
    pagination: false,
    where: {
      and: [
        {
          slug: {
            equals: slug,
          },
        },
        ...(draft ? [] : [{ _status: { equals: 'published' } }]),
      ],
    },
    populate: {
      variants: {
        title: true,
        priceInUSD: true,
        inventory: true,
        options: true,
        sku: true,
      },
    },
  })

  return result.docs?.[0] || null
})