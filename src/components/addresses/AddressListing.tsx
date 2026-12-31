'use client'

import React from 'react'
import { useAddresses } from '@payloadcms/plugin-ecommerce/client/react'
import { AddressItem } from '@/components/addresses/AddressItem'

export const AddressListing: React.FC = () => {
  const { addresses } = useAddresses()

  if (!addresses || addresses.length === 0) {
    return <p className="border-t pt-6 text-muted-foreground">You have no saved addresses.</p>
  }

  return (
    <div>
      <ul className="border-t">
        {addresses.map((address) => (
          <li key={address.id} className="border-b py-6">
            <AddressItem address={address} />
          </li>
        ))}
      </ul>
    </div>
  )
}