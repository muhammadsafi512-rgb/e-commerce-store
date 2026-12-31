import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import React from 'react'

import { CheckoutPage } from '@/components/checkout/CheckoutPage'

export default function Checkout() {
  return (
    <div className="container min-h-[90vh] pb-20 pt-10">
      <h1 className="mb-10 text-4xl font-light">Checkout</h1>

      {!process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY && (
        <p className="mb-8 text-sm text-error">
          Checkout is not available: the Stripe publishable key is not set.
        </p>
      )}

      <CheckoutPage />
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Checkout.',
  openGraph: mergeOpenGraph({
    title: 'Checkout',
    url: '/checkout',
  }),
  title: 'Checkout',
}