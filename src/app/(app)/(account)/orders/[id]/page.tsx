import type { Order } from '@/payload-types'
import type { Metadata } from 'next'

import { Price } from '@/components/Price'
import { formatDateTime } from '@/utilities/formatDateTime'
import { mergeOpenGraph } from '@/utilities/mergeOpenGraph'
import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ChevronLeftIcon } from 'lucide-react'
import { OrderLine } from '@/components/OrderLine'
import { OrderPriceSummary } from '@/components/OrderPriceSummary'
import { headers as getHeaders } from 'next/headers.js'
import configPromise from '@payload-config'
import { getPayload } from 'payload'
import { OrderStatus } from '@/components/OrderStatus'
import { AddressItem } from '@/components/addresses/AddressItem'
import { buildOrderSummary } from '@/pricing/orderSummary'

export const dynamic = 'force-dynamic'

const sectionTitle =
  'font-heading mb-4 border-b pb-3 text-[13px] font-medium uppercase tracking-[0.12em]'

type PageProps = {
  params: Promise<{ id: string }>
  searchParams: Promise<{ email?: string; accessToken?: string }>
}

export default async function Order({ params, searchParams }: PageProps) {
  const headers = await getHeaders()
  const payload = await getPayload({ config: configPromise })
  const { user } = await payload.auth({ headers })

  const { id } = await params
  const { email = '', accessToken = '' } = await searchParams

  let order: Order | null = null

  try {
    const {
      docs: [orderResult],
    } = await payload.find({
      collection: 'orders',
      user,
      overrideAccess: !Boolean(user),
      depth: 2,
      where: {
        and: [
          {
            id: {
              equals: id,
            },
          },
          ...(user
            ? [
                {
                  customer: {
                    equals: user.id,
                  },
                },
              ]
            : [
                {
                  accessToken: {
                    equals: accessToken,
                  },
                },
                ...(email
                  ? [
                      {
                        customerEmail: {
                          equals: email,
                        },
                      },
                    ]
                  : []),
              ]),
        ],
      },
      select: {
        amount: true,
        currency: true,
        items: true,
        customerEmail: true,
        customer: true,
        status: true,
        createdAt: true,
        updatedAt: true,
        shippingAddress: true,
        // Price breakdown saved at settlement (decision #40). Never select needsAttention
        // or attentionReason here: they are for admins.
        subtotal: true,
        discountCode: true,
        discountTotal: true,
        shippingTotal: true,
      },
    })

    const canAccessAsGuest =
      !user &&
      email &&
      accessToken &&
      orderResult &&
      orderResult.customerEmail &&
      orderResult.customerEmail === email
    const canAccessAsUser =
      user &&
      orderResult &&
      orderResult.customer &&
      (typeof orderResult.customer === 'object'
        ? orderResult.customer.id
        : orderResult.customer) === user.id

    if (orderResult && (canAccessAsGuest || canAccessAsUser)) {
      order = orderResult
    }
  } catch (error) {
    console.error(error)
  }

  if (!order) {
    notFound()
  }

  const summary = buildOrderSummary(order)
  const currencyCode = order.currency ?? undefined

  return (
    <div className="w-full">
      {user && (
        <Link
          className="mb-6 inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground"
          href="/orders"
        >
          <ChevronLeftIcon className="size-4" />
          All orders
        </Link>
      )}

      <div className="mb-10 flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-4">
          <h1 className="text-4xl font-light">{`Order #${order.id}`}</h1>
          {order.status && <OrderStatus status={order.status} />}
        </div>
        <p className="text-sm text-muted-foreground">
          Placed on{' '}
          <time dateTime={order.createdAt}>
            {formatDateTime({ date: order.createdAt, format: 'MMMM dd, yyyy' })}
          </time>
        </p>
      </div>

      <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <section>
          <h2 className={sectionTitle}>Items</h2>
          {summary.lines.length > 0 && (
            <ul>
              {summary.lines.map((line) => (
                <li className="border-b py-5 first:pt-0" key={line.key}>
                  <OrderLine line={line} currencyCode={currencyCode} />
                </li>
              ))}
            </ul>
          )}
        </section>

        <aside className="flex flex-col gap-8 bg-card p-6 lg:p-8">
          <div>
            <h2 className={sectionTitle}>Summary</h2>
            {summary.breakdown ? (
              <OrderPriceSummary breakdown={summary.breakdown} currencyCode={currencyCode} />
            ) : (
              <div className="flex items-center justify-between gap-2">
                <span>Total</span>
                {order.amount && (
                  <Price
                    className="text-2xl font-medium"
                    amount={order.amount}
                    currencyCode={currencyCode}
                  />
                )}
              </div>
            )}
          </div>

          {order.shippingAddress && (
            <div className="text-sm">
              <h2 className={sectionTitle}>Shipping address</h2>

              {/* @ts-expect-error - some kind of type hell */}
              <AddressItem address={order.shippingAddress} hideActions />
            </div>
          )}
        </aside>
      </div>
    </div>
  )
}

export async function generateMetadata({ params }: PageProps): Promise<Metadata> {
  const { id } = await params

  return {
    description: `Order details for order ${id}.`,
    openGraph: mergeOpenGraph({
      title: `Order ${id}`,
      url: `/orders/${id}`,
    }),
    title: `Order ${id}`,
  }
}