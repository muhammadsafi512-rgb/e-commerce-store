import { cn } from '@/utilities/cn'
import Link from 'next/link'
import React from 'react'

export const STORE_NAME = 'Cartwright Ceramics'

export function Wordmark({ className }: { className?: string }) {
  return (
    <Link
      className={cn(
        'font-heading text-center text-[15px] font-light uppercase tracking-[0.22em] md:text-2xl',
        className,
      )}
      href="/"
    >
      {STORE_NAME}
    </Link>
  )
}