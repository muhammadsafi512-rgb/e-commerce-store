import { Button } from '@/components/ui/button'
import React from 'react'

export function OpenCartButton({ quantity, ...rest }: { className?: string; quantity?: number }) {
  return (
    <Button
      variant="nav"
      size="clear"
      className="navLink relative items-end hover:cursor-pointer"
      {...rest}
    >
      <span>Cart</span>

      {quantity ? (
        <>
          <span>•</span>
          <span>{quantity}</span>
        </>
      ) : null}
    </Button>
  )
}