import type { Metadata } from 'next'

import { Button } from '@/components/ui/button'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import Link from 'next/link'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'
import { AccountForm } from '@/components/forms/AccountForm'
import { Order } from '@/payload-types'
import { OrderItem } from '@/components/OrderItem'
import { getPayload } from 'payload'
import { redirect } from 'next/navigation'

export default async function AccountPage() {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  let orders: Order[] | null = null

  if (!user) {
    redirect(
      `/login?warning=${encodeURIComponent('Please login to access your account settings.')}`,
    )
  }

  try {
    const ordersResult = await payload.find({
      collection: 'orders',
      limit: 5,
      user,
      overrideAccess: false,
      pagination: false,
      where: {
        customer: {
          equals: user?.id,
        },
      },
    })

    orders = ordersResult?.docs || []
  } catch {
    // Show the page without the order list rather than failing it.
  }

  return (
    <>
      <section>
        <h1 className="mb-8 text-4xl font-light">Account settings</h1>
        <AccountForm />
      </section>

      <section>
        <h2 className="font-heading mb-4 border-b pb-3 text-[13px] font-medium uppercase tracking-[0.12em]">Recent orders</h2>

        {(!orders || !Array.isArray(orders) || orders?.length === 0) && (
          <p className="mb-6 text-muted-foreground">You have no orders.</p>
        )}

        {orders && orders.length > 0 && (
          <ul className="mb-6">
            {orders?.map((order) => (
              <li className="border-b" key={order.id}>
                <OrderItem order={order} />
              </li>
            ))}
          </ul>
        )}

        <Button asChild variant="outline">
          <Link href="/orders">View all orders</Link>
        </Button>
      </section>
    </>
  )
}

export const metadata: Metadata = {
  description: 'Create an account or log in to your existing account.',
  openGraph: mergeOpenGraph({
    title: 'Account',
    url: '/account',
  }),
  title: 'Account',
}