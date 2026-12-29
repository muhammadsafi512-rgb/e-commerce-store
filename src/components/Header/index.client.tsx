'use client'
import { AnnouncementBar } from '@/components/AnnouncementBar'
import { Cart } from '@/components/Cart'
import { OpenCartButton } from '@/components/Cart/OpenCart'
import { CMSLink } from '@/components/Link'
import { Wordmark } from '@/components/Wordmark'
import { useAuth } from '@/providers/Auth'
import { cn } from '@/utilities/cn'
import { SearchIcon, UserIcon } from 'lucide-react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import React, { Suspense } from 'react'
import type { Header } from 'src/payload-types'

import { MobileMenu } from './MobileMenu'

type Props = {
  header: Header
}

export type NavItem = NonNullable<Header['navItems']>[number]

/** Used only when the Header global in the admin has no links. */
const fallbackMenu: NavItem[] = [
  { id: 'shop', link: { type: 'custom', label: 'Shop', url: '/shop' } },
]

const iconLink = 'flex h-10 w-10 items-center justify-center'

export function HeaderClient({ header }: Props) {
  const menu = header.navItems?.length ? header.navItems : fallbackMenu
  const pathname = usePathname()
  const { user } = useAuth()

  return (
    <header>
      <AnnouncementBar />
      <div className="relative z-20 border-b">
        <nav className="container grid h-16 grid-cols-[1fr_auto_1fr] items-center gap-2 md:h-22 md:gap-6">
          <div className="flex items-center">
            <div className="md:hidden">
              <Suspense fallback={null}>
                <MobileMenu menu={menu} />
              </Suspense>
            </div>
            <ul className="hidden items-center gap-7 md:flex">
              {menu.map((item) => {
                const url = item.link.url
                const active = Boolean(url && url !== '/' && pathname.startsWith(url))

                return (
                  <li key={item.id}>
                    <CMSLink
                      {...item.link}
                      appearance="inline"
                      className={cn(
                        'font-heading border-b border-transparent py-1 text-sm uppercase tracking-[0.12em] hover:border-foreground',
                        { 'border-foreground': active },
                      )}
                    />
                  </li>
                )
              })}
            </ul>
          </div>

          <Wordmark />

          <div className="flex items-center justify-end gap-1">
            <Link aria-label="Search products" className={cn(iconLink, 'hidden sm:flex')} href="/shop">
              <SearchIcon className="h-4.5 w-4.5" strokeWidth={1.5} />
            </Link>
            <Link
              aria-label={user ? 'Your account' : 'Log in'}
              className={cn(iconLink, 'hidden sm:flex')}
              href={user ? '/account' : '/login'}
            >
              <UserIcon className="h-4.5 w-4.5" strokeWidth={1.5} />
            </Link>
            <Suspense fallback={<OpenCartButton />}>
              <Cart />
            </Suspense>
          </div>
        </nav>
      </div>
    </header>
  )
}