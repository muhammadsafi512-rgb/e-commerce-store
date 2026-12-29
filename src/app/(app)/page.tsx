import type { Product } from '@/payload-types'
import type { Metadata } from 'next'

import { Media } from '@/components/Media'
import { ProductCard, productImage } from '@/components/ProductCard'
import { Button } from '@/components/ui/button'
import configPromise from '@payload-config'
import { ArrowRightIcon, FlameIcon, HandIcon, PackageIcon, WavesIcon } from 'lucide-react'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

export const metadata: Metadata = {
  description: 'Quiet, useful stoneware for a calm table.',
  title: 'Cartwright Ceramics',
}

// Rebuilt at most once a minute, so new products and stock badges show without a redeploy.
export const revalidate = 60

const FEATURES = [
  { icon: HandIcon, text: 'Each piece is glazed by hand, so no two are quite alike.', title: 'Made by hand' },
  { icon: WavesIcon, text: 'Our tableware goes in the dishwasher and microwave.', title: 'Easy to live with' },
  { icon: FlameIcon, text: 'Sturdy stoneware, made for every day.', title: 'Built to last' },
  { icon: PackageIcon, text: 'Made in small batches, a few pieces at a time.', title: 'Small batches' },
]

type CategoryRef = number | string | { id: number | string }

const inCategory = (product: Partial<Product>, categoryID: number | string): boolean =>
  ((product.categories ?? []) as CategoryRef[]).some(
    (c) => (typeof c === 'object' ? c.id : c) === categoryID,
  )

const getHomeData = async () => {
  const payload = await getPayload({ config: configPromise })

  const [products, categories] = await Promise.all([
    payload.find({
      collection: 'products',
      depth: 1,
      draft: false,
      limit: 100,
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
      sort: '-createdAt',
    }),
    payload.find({
      collection: 'categories',
      depth: 0,
      limit: 5,
      overrideAccess: false,
      sort: 'title',
    }),
  ])

  return { categories: categories.docs, products: products.docs as Partial<Product>[] }
}

function Picture({ product, sizes }: { product?: Partial<Product>; sizes: string }) {
  const image = product ? productImage(product) : null

  return image ? (
    <Media fill htmlElement={null} imgClassName="object-cover" resource={image} size={sizes} />
  ) : null
}

const eyebrow = 'font-heading text-[13px] font-medium uppercase tracking-[0.12em] text-brand'
const sectionTitle = 'text-3xl font-light md:text-4xl'
const textLink =
  'font-heading inline-flex items-center gap-2 text-[13px] font-medium uppercase tracking-[0.12em]'

export default async function HomePage() {
  const { categories, products } = await getHomeData()
  const pictured = products.filter(productImage)

  // One picture per category first, so the hero is not three of the same kind.
  const perCategory = categories
    .map((category) => pictured.find((p) => inCategory(p, category.id)))
    .filter((p): p is Partial<Product> => Boolean(p))
  const hero = [...new Set([...perCategory, ...pictured])].slice(0, 3)
  const about = pictured.find((p) => !hero.includes(p)) ?? pictured[0]

  const tiles = [
    ...categories.map((category) => ({
      href: `/shop?category=${category.id}`,
      key: String(category.id),
      product: pictured.find((p) => inCategory(p, category.id)),
      title: category.title,
    })),
    { href: '/shop', key: 'all', product: pictured[pictured.length - 1], title: 'All products' },
  ]

  return (
    <>
      <section className="bg-hero">
        <div className="container grid items-center gap-10 py-16 lg:min-h-[40rem] lg:grid-cols-2">
          <div className="flex max-w-md flex-col items-start gap-5">
            <p className={eyebrow}>Small-batch stoneware</p>
            <h1 className="text-4xl font-light leading-tight md:text-[52px]">
              Quiet objects for a calm table.
            </h1>
            <p className="text-muted-foreground">
              Mugs, bowls, plates and vases in soft glazes. Made in small batches, built to last.
            </p>
            <Button asChild>
              <Link href="/shop">See products</Link>
            </Button>
          </div>

          {hero.length ? (
            <div className="grid grid-cols-3 items-end gap-3 md:gap-6">
              {hero.map((product, index) => (
                <Link
                  aria-label={product.title ?? 'Product'}
                  className={index === 1 ? 'relative aspect-[3/4]' : 'relative aspect-square'}
                  href={`/products/${product.slug}`}
                  key={product.slug}
                >
                  <Picture product={product} sizes="(max-width: 1024px) 33vw, 17vw" />
                </Link>
              ))}
            </div>
          ) : null}
        </div>
      </section>

      <section className="container py-20">
        <h2 className={`${sectionTitle} mb-8`}>Shop by category</h2>
        <ul className="grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-x-6">
          {tiles.map((tile) => (
            <li key={tile.key}>
              <Link className="group block" href={tile.href}>
                <div className="relative aspect-[4/3] overflow-hidden bg-card">
                  <Picture product={tile.product} sizes="(max-width: 768px) 50vw, 33vw" />
                </div>
                <span className="mt-3 flex items-center justify-between gap-2">
                  {tile.title}
                  <ArrowRightIcon
                    className="h-4 w-4 transition group-hover:translate-x-1"
                    strokeWidth={1.5}
                  />
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </section>

      <section className="bg-card">
        <ul className="container grid gap-8 py-14 sm:grid-cols-2 lg:grid-cols-4">
          {FEATURES.map(({ icon: Icon, text, title }) => (
            <li className="flex flex-col gap-2" key={title}>
              <Icon className="h-5 w-5" strokeWidth={1.5} />
              <h3 className="mt-2 font-medium">{title}</h3>
              <p className="text-sm text-muted-foreground">{text}</p>
            </li>
          ))}
        </ul>
      </section>

      {products.length ? (
        <section className="container py-20">
          <div className="mb-8 flex items-end justify-between gap-4">
            <h2 className={sectionTitle}>New arrivals</h2>
            <Link className={textLink} href="/shop">
              View all <ArrowRightIcon className="h-4 w-4" strokeWidth={1.5} />
            </Link>
          </div>
          <ul className="grid grid-cols-2 gap-x-3 gap-y-8 lg:grid-cols-4 lg:gap-x-6">
            {products.slice(0, 4).map((product) => (
              <li key={product.slug}>
                <ProductCard product={product} />
              </li>
            ))}
          </ul>
        </section>
      ) : null}

      <section className="container grid items-center gap-10 pb-24 md:grid-cols-2">
        <div className="relative aspect-[8/7] bg-card">
          <Picture product={about} sizes="(max-width: 768px) 100vw, 50vw" />
        </div>
        <div className="flex max-w-md flex-col gap-4">
          <p className={eyebrow}>About the studio</p>
          <h2 className={sectionTitle}>Less, but better.</h2>
          <p className="text-muted-foreground">
            We make a small range of pieces and make them well. Soft shapes, calm colours and nothing
            you do not need. Designed to be used every day and to look good doing it.
          </p>
        </div>
      </section>
    </>
  )
}