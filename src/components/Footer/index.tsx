import type { Footer } from '@/payload-types'

import { CMSLink } from '@/components/Link'
import { STORE_NAME, Wordmark } from '@/components/Wordmark'
import { getCachedGlobal } from '@/utilities/getGlobals'
import configPromise from '@payload-config'
import { unstable_cache } from 'next/cache'
import Link from 'next/link'
import { getPayload } from 'payload'
import React from 'react'

// Refreshed every five minutes, so a new category shows up without a redeploy.
const getFooterCategories = unstable_cache(
  async () => {
    const payload = await getPayload({ config: configPromise })
    const { docs } = await payload.find({
      collection: 'categories',
      depth: 0,
      limit: 6,
      overrideAccess: false,
      select: { title: true },
      sort: 'title',
    })

    return docs.map(({ id, title }) => ({ id, title }))
  },
  ['footer-categories'],
  { revalidate: 300 },
)

const heading = 'mb-4 text-[13px] font-medium uppercase tracking-[0.12em] text-foreground'

export async function Footer() {
  const footer: Footer = await getCachedGlobal('footer', 1)()
  const menu = footer.navItems || []
  // The footer is on every page: if the categories cannot be read, show the rest.
  const categories = await getFooterCategories().catch(() => [])

  return (
    <footer className="mt-auto bg-card text-[15px] text-muted-foreground">
      <div className="container grid gap-10 py-14 sm:grid-cols-2 lg:grid-cols-[2fr_1fr_1fr_1fr]">
        <div className="flex flex-col items-start gap-3">
          <Wordmark className="text-left text-foreground md:text-[22px]" />
          <p className="max-w-xs">Quiet, useful stoneware for a calm table.</p>
        </div>

        <nav aria-label="Shop">
          <h2 className={heading}>Shop</h2>
          <ul className="flex flex-col gap-2">
            <li>
              <Link className="hover:text-foreground" href="/shop">
                All products
              </Link>
            </li>
            {categories.map((category) => (
              <li key={category.id}>
                <Link className="hover:text-foreground" href={`/shop?category=${category.id}`}>
                  {category.title}
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <nav aria-label="Your orders">
          <h2 className={heading}>Orders</h2>
          <ul className="flex flex-col gap-2">
            <li>
              <Link className="hover:text-foreground" href="/find-order">
                Find my order
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/orders">
                Order history
              </Link>
            </li>
            <li>
              <Link className="hover:text-foreground" href="/account">
                Your account
              </Link>
            </li>
          </ul>
        </nav>

        {menu.length ? (
          <nav aria-label="More">
            <h2 className={heading}>More</h2>
            <ul className="flex flex-col gap-2">
              {menu.map((item) => (
                <li key={item.id}>
                  <CMSLink {...item.link} appearance="inline" className="hover:text-foreground" />
                </li>
              ))}
            </ul>
          </nav>
        ) : null}
      </div>

      <div className="border-t py-6 text-[13px]">
        <div className="container flex flex-col gap-2 md:flex-row md:justify-between">
          <p>
            &copy; {new Date().getFullYear()} {STORE_NAME}
          </p>
          <p>Demo store: Stripe test mode, no real charges.</p>
        </div>
      </div>
    </footer>
  )
}