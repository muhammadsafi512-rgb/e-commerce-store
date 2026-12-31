import type { Order } from '@/payload-types'
import type { Metadata } from 'next'

import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'

import { OrderItem } from '@/components/OrderItem'
import { Button } from '@/components/ui/button'
import Link from 'next/link'
import { headers as getHeaders } from 'next/headers'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { redirect } from 'next/navigation'

export default async function Orders() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  let orders: Order[] | null = null

  if (!user) {
    redirect(`/login?warning=${encodeURIComponent('Please login to access your orders.')}`)
  }

  try {
    const ordersResult = await payload.find({
      collection: 'orders',
      limit: 0,
      pagination: false,
      user,
      overrideAccess: false,
      where: {
        customer: {
          equals: user?.id,
        },
      },
    })

    orders = ordersResult?.docs || []
  } catch {}

  return (
    <div className="w-full">
      <h1 className="mb-8 text-4xl font-light">Orders</h1>

      {(!orders || !Array.isArray(orders) || orders?.length === 0) && (
        <div className="flex flex-col items-start gap-6 border-t pt-6">
          <p className="text-muted-foreground">You have no orders.</p>
          <Button asChild>
            <Link href="/shop">Continue shopping</Link>
          </Button>
        </div>
      )}

      {orders && orders.length > 0 && (
        <ul className="border-t">
          {orders?.map((order) => (
            <li className="border-b" key={order.id}>
              <OrderItem order={order} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export const metadata: Metadata = {
  description: 'Your orders.',
  openGraph: mergeOpenGraph({
    title: 'Orders',
    url: '/orders',
  }),
  title: 'Orders',
}