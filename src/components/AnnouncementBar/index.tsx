'use client'

import { useShippingInfo } from '@/components/FreeShippingNotice/useShippingInfo'
import { Price } from '@/components/Price'
import React from 'react'

/**
 * The thin bar above the header. The threshold comes from the site settings through the
 * public shipping route (decision #49), never from a number typed into the code.
 */
export function AnnouncementBar() {
  const settings = useShippingInfo()

  let message: React.ReactNode = 'Small-batch stoneware'

  if (settings) {
    message =
      settings.flatShippingCents === 0 ? (
        'Free shipping on every order'
      ) : (
        <>
          Orders over <Price amount={settings.freeShippingThresholdCents} as="span" /> ship free
        </>
      )
  }

  return (
    <div className="bg-primary px-4 py-2.5 text-center text-xs font-medium uppercase tracking-[0.1em] text-primary-foreground">
      {message}
    </div>
  )
}