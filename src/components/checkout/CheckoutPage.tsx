'use client'

import { Media } from '@/components/Media'
import { FreeShippingNotice } from '@/components/FreeShippingNotice'
import { StockNotice } from '@/components/StockNotice'
import {
  CART_UNAVAILABLE_CODE,
  availabilityFromShortages,
  cartAvailability,
  hasStockProblem,
  shortagesFromError,
  worstAvailability,
  type ServerShortage,
} from '@/pricing/cartAvailability'
import { Message } from '@/components/Message'
import { Price } from '@/components/Price'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useAuth } from '@/providers/Auth'
import { Elements } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react'

import { CheckoutForm } from '@/components/forms/CheckoutForm'
import { useAddresses, useCart, usePayments } from '@payloadcms/plugin-ecommerce/client/react'
import { CheckoutAddresses } from '@/components/checkout/CheckoutAddresses'
import { CreateAddressModal } from '@/components/addresses/CreateAddressModal'
import { Address } from '@/payload-types'
import { Checkbox } from '@/components/ui/checkbox'
import { AddressItem } from '@/components/addresses/AddressItem'
import { FormItem } from '@/components/forms/FormItem'
import { toast } from 'sonner'
import { LoadingSpinner } from '@/components/LoadingSpinner'
import { Product, Variant } from '@/payload-types'

type GalleryItem = NonNullable<Product['gallery']>[number]
type VariantOptionRef = NonNullable<Variant['options']>[number]

/**
 * Price breakdown returned by the server when payment is initiated (cents): items,
 * discount (when a code was used), shipping and the total.
 * It is only for display: the amount charged is the one on the PaymentIntent.
 */
type Pricing = {
  discountCode: null | string
  discountTotal: number
  shippingTotal: number
  subtotal: number
  total: number
}

const readPricing = (value: unknown): null | Pricing => {
  if (typeof value !== 'object' || value === null) return null
  const p = value as Record<string, unknown>
  const isCents = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0

  if (
    !isCents(p.subtotal) ||
    !isCents(p.discountTotal) ||
    !isCents(p.shippingTotal) ||
    !isCents(p.total)
  ) {
    return null
  }

  return {
    discountCode: typeof p.discountCode === 'string' ? p.discountCode : null,
    discountTotal: p.discountTotal,
    shippingTotal: p.shippingTotal,
    subtotal: p.subtotal,
    total: p.total,
  }
}

const apiKey = `${process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY}`
const stripe = loadStripe(apiKey)

const sectionTitle =
  'font-heading mb-5 border-b pb-3 text-[13px] font-medium uppercase tracking-[0.12em]'

export const CheckoutPage: React.FC = () => {
  const { user } = useAuth()
  const router = useRouter()
  const { cart, refreshCart } = useCart()
  const [error, setError] = useState<null | string>(null)
  /**
   * State to manage the email input for guest checkout.
   */
  const [email, setEmail] = useState('')
  const [emailEditable, setEmailEditable] = useState(true)
  const [paymentData, setPaymentData] = useState<null | Record<string, unknown>>(null)
  const { initiatePayment } = usePayments()
  const { addresses } = useAddresses()
  const [shippingAddress, setShippingAddress] = useState<Partial<Address>>()
  const [billingAddress, setBillingAddress] = useState<Partial<Address>>()
  const [billingAddressSameAsShipping, setBillingAddressSameAsShipping] = useState(true)
  const [isProcessingPayment, setProcessingPayment] = useState(false)
  const [discountCode, setDiscountCode] = useState('')
  // Lines the server refused because of stock (decision #50).
  const [serverShortages, setServerShortages] = useState<ServerShortage[]>([])
  const stockChecked = useRef(false)

  const cartIsEmpty = !cart || !cart.items || !cart.items.length

  // Pre-check (decision #50): reload the cart once when checkout opens, so the stock shown
  // is current and not what the cart held when the page was first loaded.
  useEffect(() => {
    if (stockChecked.current) return
    stockChecked.current = true
    void refreshCart()
  }, [refreshCart])

  const stock = useMemo(
    () =>
      worstAvailability(
        availabilityFromShortages(cart?.items, serverShortages),
        cartAvailability(cart?.items),
      ),
    [cart?.items, serverShortages],
  )
  const stockProblem = hasStockProblem(stock)

  const canGoToPayment = Boolean(
    (email || user) && billingAddress && (billingAddressSameAsShipping || shippingAddress),
  )

  // On initial load wait for addresses to be loaded and check to see if we can prefill a default one
  useEffect(() => {
    if (!shippingAddress) {
      if (addresses && addresses.length > 0) {
        const defaultAddress = addresses[0]
        if (defaultAddress) {
          setBillingAddress(defaultAddress)
        }
      }
    }
    // Runs when the saved addresses load; it must not re-run when the shipping address changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [addresses])

  useEffect(() => {
    return () => {
      setShippingAddress(undefined)
      setBillingAddress(undefined)
      setBillingAddressSameAsShipping(true)
      setEmail('')
      setEmailEditable(true)
    }
  }, [])

  const initiatePaymentIntent = useCallback(
    async (paymentID: string) => {
      // Clear the message from a previous try (for example a rejected discount code).
      setError(null)
      setServerShortages([])

      try {
        const code = discountCode.trim()

        const paymentData = (await initiatePayment(paymentID, {
          additionalData: {
            ...(email ? { customerEmail: email } : {}),
            ...(code ? { discountCode: code } : {}),
            billingAddress,
            shippingAddress: billingAddressSameAsShipping ? billingAddress : shippingAddress,
          },
        })) as Record<string, unknown>

        if (paymentData?.['clientSecret']) {
          setPaymentData(paymentData)
        } else {
          // No client secret means no payment was created, so there is nothing to pay.
          const errorMessage = 'An error occurred while initiating payment.'
          setError(errorMessage)
          toast.error(errorMessage)
        }
      } catch (error) {
        // The message is JSON from the server; anything else (for example a network
        // failure) is not, so parsing must not be allowed to throw.
        let errorData: { cause?: { code?: string } } = {}
        try {
          errorData = error instanceof Error ? JSON.parse(error.message) : {}
        } catch {
          errorData = {}
        }

        let errorMessage = 'An error occurred while initiating payment.'

        if (errorData?.cause?.code === CART_UNAVAILABLE_CODE) {
          // The server names every sold-out or short line. Mark them, and reload the cart so
          // the stock shown is current.
          setServerShortages(
            shortagesFromError(error instanceof Error ? error.message : null) ?? [],
          )
          void refreshCart()
          errorMessage =
            'Some items in your cart are sold out or no longer available in the quantity you chose. Update your cart, then try again.'
        } else if (errorData?.cause?.code === 'OutOfStock') {
          errorMessage = 'One or more items in your cart are out of stock.'
        } else if (errorData?.cause?.code === 'DiscountCodeRejected') {
          errorMessage = "This discount code isn't valid for this order."
        }

        setError(errorMessage)
        toast.error(errorMessage)
      }
    },
    [
      billingAddress,
      billingAddressSameAsShipping,
      discountCode,
      email,
      initiatePayment,
      refreshCart,
      shippingAddress,
    ],
  )

  const pricing = readPricing(paymentData?.['pricing'])

  if (!stripe) return null

  if (cartIsEmpty && isProcessingPayment) {
    return (
      <div className="flex w-full flex-col items-center gap-6 py-12">
        <p className="text-2xl font-light">Processing your payment...</p>
        <LoadingSpinner />
      </div>
    )
  }

  if (cartIsEmpty) {
    return (
      <div className="flex flex-col items-start gap-6 py-6">
        <p className="text-muted-foreground">Your cart is empty.</p>
        <Button asChild>
          <Link href="/shop">Continue shopping</Link>
        </Button>
      </div>
    )
  }

  return (
    <div className="grid items-start gap-12 lg:grid-cols-[minmax(0,1fr)_26rem] xl:gap-20">
      <div className="flex min-w-0 flex-col gap-12">
        <section>
          <h2 className={sectionTitle}>Contact</h2>

          {user ? (
            <div className="flex flex-col gap-1">
              <p>{user.email}</p>
              <p className="text-sm text-muted-foreground">
                Not you?{' '}
                <Link className="text-foreground underline underline-offset-4" href="/logout">
                  Log out
                </Link>
              </p>
            </div>
          ) : (
            <div className="flex max-w-md flex-col gap-6">
              <p className="text-sm text-muted-foreground">
                Check out as a guest with your email, or{' '}
                <Link className="text-foreground underline underline-offset-4" href="/login">
                  log in
                </Link>{' '}
                or{' '}
                <Link className="text-foreground underline underline-offset-4" href="/create-account">
                  create an account
                </Link>
                .
              </p>

              <FormItem>
                <Label htmlFor="email">Email address</Label>
                <Input
                  disabled={!emailEditable}
                  id="email"
                  name="email"
                  onChange={(e) => setEmail(e.target.value)}
                  required
                  type="email"
                />
              </FormItem>

              <Button
                className="self-start"
                disabled={!email || !emailEditable}
                onClick={(e) => {
                  e.preventDefault()
                  setEmailEditable(false)
                }}
                variant="outline"
              >
                Continue as guest
              </Button>
            </div>
          )}
        </section>

        <section className="flex flex-col items-start gap-6">
          <h2 className={`${sectionTitle} !mb-0 w-full`}>Address</h2>

          {billingAddress ? (
            <div className="w-full border p-5 text-sm">
              <AddressItem
                actions={
                  <Button
                    variant={'outline'}
                    disabled={Boolean(paymentData)}
                    onClick={(e) => {
                      e.preventDefault()
                      setBillingAddress(undefined)
                    }}
                  >
                    Remove
                  </Button>
                }
                address={billingAddress}
              />
            </div>
          ) : user ? (
            <CheckoutAddresses heading="Billing address" setAddress={setBillingAddress} />
          ) : (
            <CreateAddressModal
              disabled={!email || Boolean(emailEditable)}
              callback={(address) => {
                setBillingAddress(address)
              }}
              skipSubmission={true}
            />
          )}

          <div className="flex items-center gap-3">
            <Checkbox
              id="shippingTheSameAsBilling"
              checked={billingAddressSameAsShipping}
              disabled={Boolean(paymentData || (!user && (!email || Boolean(emailEditable))))}
              onCheckedChange={(state) => {
                setBillingAddressSameAsShipping(state as boolean)
              }}
            />
            <Label htmlFor="shippingTheSameAsBilling">Shipping is the same as billing</Label>
          </div>

          {!billingAddressSameAsShipping &&
            (shippingAddress ? (
              <div className="w-full border p-5 text-sm">
                <AddressItem
                  actions={
                    <Button
                      variant={'outline'}
                      disabled={Boolean(paymentData)}
                      onClick={(e) => {
                        e.preventDefault()
                        setShippingAddress(undefined)
                      }}
                    >
                      Remove
                    </Button>
                  }
                  address={shippingAddress}
                />
              </div>
            ) : user ? (
              <CheckoutAddresses
                heading="Shipping address"
                description="Please select a shipping address."
                setAddress={setShippingAddress}
              />
            ) : (
              <CreateAddressModal
                callback={(address) => {
                  setShippingAddress(address)
                }}
                disabled={!email || Boolean(emailEditable)}
                skipSubmission={true}
              />
            ))}
        </section>

        {!paymentData && (
          <section className="flex flex-col gap-6">
            <FormItem className="max-w-md">
              <Label htmlFor="discountCode">Discount code (optional)</Label>
              <Input
                autoComplete="off"
                id="discountCode"
                maxLength={32}
                name="discountCode"
                onChange={(e) => setDiscountCode(e.target.value)}
                value={discountCode}
              />
            </FormItem>

            {stockProblem && (
              <p className="text-sm font-medium text-error" role="status">
                Some items in your cart are sold out or short on stock. Check the marked items in
                your cart, then go to payment.
              </p>
            )}

            <Button
              className="h-13 w-full"
              disabled={!canGoToPayment}
              onClick={(e) => {
                e.preventDefault()
                void initiatePaymentIntent('stripe')
              }}
            >
              Go to payment
            </Button>
          </section>
        )}

        {!paymentData?.['clientSecret'] && error && (
          <div className="flex flex-col items-start gap-4">
            <p className="w-full border border-error p-4 text-sm text-error" role="alert">
              {error}
            </p>

            <Button
              onClick={(e) => {
                e.preventDefault()
                router.refresh()
              }}
              variant="outline"
            >
              Try again
            </Button>
          </div>
        )}

        <Suspense fallback={<React.Fragment />}>
          {/* @ts-ignore */}
          {paymentData && paymentData?.['clientSecret'] && (
            <section>
              <h2 className={sectionTitle}>Payment</h2>
              {error && <p className="mb-4 text-sm text-error">{`Error: ${error}`}</p>}
              <Elements
                options={{
                  appearance: {
                    theme: 'stripe',
                    variables: {
                      borderRadius: '0px',
                      colorBackground: '#fafaf8',
                      colorDanger: '#a33a2a',
                      colorPrimary: '#1f1f1d',
                      colorText: '#1f1f1d',
                      colorTextPlaceholder: '#6b6a65',
                      fontFamily: 'Karla, sans-serif',
                      fontSizeBase: '16px',
                      gridColumnSpacing: '20px',
                      gridRowSpacing: '20px',
                      spacingUnit: '4px',
                    },
                  },
                  clientSecret: paymentData['clientSecret'] as string,
                  // The card fields are in Stripe's own frame, which needs the font itself.
                  fonts: [
                    { cssSrc: 'https://fonts.googleapis.com/css2?family=Karla:wght@400;500' },
                  ],
                }}
                stripe={stripe}
              >
                <div className="flex flex-col gap-4">
                  <CheckoutForm
                    customerEmail={email}
                    billingAddress={billingAddress}
                    setProcessingPayment={setProcessingPayment}
                  />
                  <Button variant="ghost" className="self-center" onClick={() => setPaymentData(null)}>
                    Cancel payment
                  </Button>
                  <p className="text-center text-xs text-muted-foreground">
                    Demo store in Stripe test mode. No real charges.
                  </p>
                </div>
              </Elements>
            </section>
          )}
        </Suspense>
      </div>

      <aside className="bg-card p-6 lg:sticky lg:top-6 lg:p-8">
        <h2 className={sectionTitle}>Your order</h2>

        <ul className="border-b">
          {cart?.items?.map((item, index) => {
            if (typeof item.product !== 'object' || !item.product || !item.quantity) return null

            const {
              product,
              product: { meta, title, gallery },
              quantity,
              variant,
            } = item

            let image = gallery?.[0]?.image || meta?.image
            let price = product?.priceInUSD

            const isVariant = Boolean(variant) && typeof variant === 'object'

            if (isVariant) {
              price = variant?.priceInUSD

              const imageVariant = product.gallery?.find((item: GalleryItem) => {
                if (!item.variantOption) return false
                const variantOptionID =
                  typeof item.variantOption === 'object'
                    ? item.variantOption.id
                    : item.variantOption

                const hasMatch = variant?.options?.some((option: VariantOptionRef) => {
                  if (typeof option === 'object') return option.id === variantOptionID
                  else return option === variantOptionID
                })

                return hasMatch
              })

              if (imageVariant && typeof imageVariant.image !== 'string') {
                image = imageVariant.image
              }
            }

            return (
              <li className="flex gap-4 pb-5" key={index}>
                <div className="relative size-20 flex-none overflow-hidden bg-background">
                  {image && typeof image === 'object' && (
                    <Media
                      fill
                      htmlElement={null}
                      imgClassName="object-cover"
                      resource={image}
                      size="80px"
                    />
                  )}
                </div>

                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <div className="flex items-start justify-between gap-3">
                    <p className="leading-tight">{title}</p>
                    {typeof price === 'number' && (
                      <Price amount={price * quantity} as="span" className="text-sm font-medium" />
                    )}
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {[
                      variant && typeof variant === 'object'
                        ? variant.options
                            ?.map((option: VariantOptionRef) =>
                              typeof option === 'object' ? option.label : null,
                            )
                            .filter(Boolean)
                            .join(', ')
                        : null,
                      `Qty ${quantity}`,
                    ]
                      .filter(Boolean)
                      .join(' · ')}
                  </p>
                  <StockNotice availability={stock[index]} />
                </div>
              </li>
            )
          })}
        </ul>

        <div className="flex flex-col gap-3 py-5 text-sm">
          {pricing ? (
            <>
              <div className="flex items-center justify-between gap-2">
                <span>Subtotal</span>
                <Price amount={pricing.subtotal} />
              </div>
              {pricing.discountCode && (
                <div className="flex items-center justify-between gap-2">
                  <span>Discount ({pricing.discountCode})</span>
                  <span className="flex items-center">
                    <span>-</span>
                    <Price amount={pricing.discountTotal} />
                  </span>
                </div>
              )}
              <div className="flex items-center justify-between gap-2">
                <span>Shipping</span>
                {pricing.shippingTotal === 0 ? (
                  <span>Free</span>
                ) : (
                  <Price amount={pricing.shippingTotal} />
                )}
              </div>
            </>
          ) : (
            <>
              <FreeShippingNotice subtotal={cart.subtotal} />
              <p className="text-muted-foreground">Shipping is added when you go to payment.</p>
            </>
          )}
        </div>

        <div className="flex items-center justify-between gap-2 border-t pt-5">
          <span>Total</span>
          <Price
            className="text-2xl font-medium"
            amount={pricing ? pricing.total : cart.subtotal || 0}
          />
        </div>
      </aside>
    </div>
  )
}