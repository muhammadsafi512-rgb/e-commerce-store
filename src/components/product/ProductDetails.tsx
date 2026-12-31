'use client'

import { Price } from '@/components/Price'
import { useShippingInfo } from '@/components/FreeShippingNotice/useShippingInfo'
import { PlusIcon } from 'lucide-react'
import React from 'react'

function Section({ children, title }: { children: React.ReactNode; title: string }) {
  return (
    <details className="group border-t last:border-b">
      <summary className="font-heading flex cursor-pointer list-none items-center justify-between py-4 text-[13px] font-medium uppercase tracking-[0.12em] [&::-webkit-details-marker]:hidden">
        {title}
        <PlusIcon className="size-4 transition-transform group-open:rotate-45" strokeWidth={1.5} />
      </summary>
      <div className="pb-5 text-sm text-muted-foreground">{children}</div>
    </details>
  )
}

export function ProductDetails({ rows }: { rows: { label: string; value: string }[] }) {
  const shipping = useShippingInfo()

  return (
    <div>
      {rows.length ? (
        <Section title="Details">
          <dl className="grid grid-cols-[7rem_1fr] gap-y-1">
            {rows.map((row) => (
              <React.Fragment key={row.label}>
                <dt>{row.label}</dt>
                <dd className="text-foreground">{row.value}</dd>
              </React.Fragment>
            ))}
          </dl>
        </Section>
      ) : null}

      <Section title="Shipping">
        {shipping ? (
          shipping.flatShippingCents === 0 ? (
            <p>Shipping is free on every order.</p>
          ) : (
            <p>
              Flat rate of <Price amount={shipping.flatShippingCents} as="span" />, free from{' '}
              <Price amount={shipping.freeShippingThresholdCents} as="span" /> after any discount
              code. The exact amount is shown before you pay.
            </p>
          )
        ) : (
          <p>The shipping cost is shown at checkout before you pay.</p>
        )}
        <p className="mt-2">This is a demo store in Stripe test mode. Nothing is shipped.</p>
      </Section>
    </div>
  )
}