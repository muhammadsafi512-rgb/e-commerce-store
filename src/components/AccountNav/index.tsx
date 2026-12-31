'use client'

import clsx from 'clsx'
import Link from 'next/link'
import { usePathname } from 'next/navigation'

type Props = {
  className?: string
}

export const AccountNav: React.FC<Props> = ({ className }) => {
  const pathname = usePathname()

  const linkClass = (active: boolean) =>
    clsx(
      'font-heading text-[13px] font-medium uppercase tracking-[0.12em] border-b py-1 transition-colors hover:text-foreground',
      active ? 'border-foreground text-foreground' : 'border-transparent text-muted-foreground',
    )

  return (
    <div className={clsx(className)}>
      <ul className="flex flex-col items-start gap-3">
        <li>
          <Link className={linkClass(pathname === '/account')} href="/account">
            Account settings
          </Link>
        </li>
        <li>
          <Link className={linkClass(pathname === '/account/addresses')} href="/account/addresses">
            Addresses
          </Link>
        </li>
        <li>
          <Link className={linkClass(pathname.includes('/orders'))} href="/orders">
            Orders
          </Link>
        </li>
      </ul>

      <hr className="w-full" />

      <Link className={linkClass(pathname === '/logout')} href="/logout">
        Log out
      </Link>
    </div>
  )
}