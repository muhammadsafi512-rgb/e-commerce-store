'use client'

import type { Product } from '@/payload-types'

import { cn } from '@/utilities/cn'
import { GLAZE_COLORS } from '@/utilities/glazeColors'
import { optionGroups } from '@/utilities/productPage'
import { usePathname, useSearchParams } from 'next/navigation'
import React from 'react'

import { useSelectedVariant } from './useSelectedVariant'

export function VariantSelector({ product }: { product: Product }) {
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const { selected, variants } = useSelectedVariant(product)
  const groups = optionGroups(product.variantTypes, variants, selected)

  if (!groups.length) return null

  // Updates the URL (and `useSearchParams`) without asking the server for the page again.
  const select = (variantID: number | string) => {
    const params = new URLSearchParams(searchParams.toString())
    params.set('variant', String(variantID))
    window.history.replaceState(null, '', `${pathname}?${params.toString()}`)
  }

  return (
    <div className="flex flex-col gap-5">
      {groups.map((group) => {
        const chosen = group.choices.find((c) => c.selected)
        const swatches = group.choices.every((c) => GLAZE_COLORS[c.value])

        return (
          <div key={group.id}>
            <p className="font-heading mb-3 text-[13px] font-medium uppercase tracking-[0.12em]">
              {group.label}
              {chosen ? `: ${chosen.label}` : ''}
              {chosen?.soldOut ? <span className="text-muted-foreground"> (sold out)</span> : null}
            </p>

            <div className="flex flex-wrap gap-2.5">
              {group.choices.map((choice) => {
                const name = `${choice.label}${choice.soldOut ? ' (sold out)' : ''}`

                return swatches ? (
                  <button
                    aria-label={name}
                    aria-pressed={choice.selected}
                    className={cn(
                      'relative size-10 cursor-pointer border p-[3px]',
                      choice.selected ? 'border-foreground' : 'border-border',
                    )}
                    key={choice.id}
                    onClick={() => select(choice.variantID)}
                    title={name}
                    type="button"
                  >
                    <span className="block size-full" style={{ backgroundColor: GLAZE_COLORS[choice.value] }} />
                    {choice.soldOut ? (
                      <span
                        aria-hidden
                        className="absolute left-1/2 top-1/2 h-px w-12 -translate-x-1/2 -translate-y-1/2 -rotate-45 bg-foreground"
                      />
                    ) : null}
                  </button>
                ) : (
                  <button
                    aria-label={name}
                    aria-pressed={choice.selected}
                    className={cn(
                      'h-11 min-w-24 cursor-pointer border px-5 text-sm',
                      choice.selected
                        ? 'border-primary bg-primary text-primary-foreground'
                        : 'border-border hover:border-foreground',
                      choice.soldOut && 'line-through',
                    )}
                    key={choice.id}
                    onClick={() => select(choice.variantID)}
                    title={name}
                    type="button"
                  >
                    {choice.label}
                  </button>
                )
              })}
            </div>
          </div>
        )
      })}
    </div>
  )
}