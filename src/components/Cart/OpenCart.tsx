import { Button } from '@/components/ui/button'
import { ShoppingBagIcon } from 'lucide-react'
import React from 'react'

export function OpenCartButton({ quantity, ...rest }: { className?: string; quantity?: number }) {
  return (
    <Button
      aria-label={quantity ? `Cart, ${quantity} items` : 'Cart'}
      className="h-10 min-w-10 gap-1.5"
      size="clear"
      variant={null}
      {...rest}
    >
      <ShoppingBagIcon className="size-4.5" strokeWidth={1.5} />
      {quantity ? <span>{quantity}</span> : null}
    </Button>
  )
}