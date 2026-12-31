import type { Availability } from '@/utilities/productPage'

import { cn } from '@/utilities/cn'
import React from 'react'

export function StockIndicator({ stock }: { stock: Availability }) {
  return (
    <p
      aria-live="polite"
      className={cn(
        'min-h-5 text-sm',
        stock.tone === 'low' && 'text-warning',
        stock.tone === 'out' && 'text-error',
        stock.tone === 'ok' && 'text-muted-foreground',
      )}
    >
      {stock.message}
    </p>
  )
}