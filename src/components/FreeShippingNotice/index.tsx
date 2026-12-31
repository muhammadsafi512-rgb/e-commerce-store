'use client'

import { Price } from '@/components/Price'
import { freeShippingProgress, type FreeShippingProgress } from '@/pricing/freeShippingProgress'
import type { ShippingSettings } from '@/pricing/shippingSettings'

import { useShippingInfo } from './useShippingInfo'

type Props = {
    className?: string
    /** Cart subtotal in cents, before any discount code. */
    subtotal: number | null | undefined 
}

/**
 * Tells the shopper about the free-shipping threshold before payment (decision #49).
 * Display only: the server decides the real shipping at checkout, after discount codes.
 * Renders nothing until the settings are loaded, and nothing if they are unavailable.
 */

export const FreeShippingNotice: React.FC<Props> = ({ className, subtotal }) => {
    const settings = useShippingInfo()

    return <FreeShippingNoticeView className={className} subtotal={subtotal} settings={settings} />
}

/** The part with no data fetching, so it can be rendered and tested on its own. */

export const FreeShippingNoticeView: React.FC<Props & { settings: null | ShippingSettings }> = ({
    className,
    settings,
    subtotal,
}) => {
    const progress: FreeShippingProgress = freeShippingProgress({ subtotal, settings })

    if (progress.kind === 'unavailable') return null
    if (progress.kind === 'always_free') {
        return (
    <div className={className} data-testid="free-shipping-notice">
        <p className="text-sm font-medium">
            Free shipping on every order!
        </p>
    </div>
    )
}

    const { flatShippingCents, percent, thresholdCents } = progress
    return (
        <div className={className} data-testid="free-shipping-notice">
            <p className="text-sm font-medium">
                {progress.kind === 'free' ? (
                    'You have qualified for free shipping!'
                ):(
                <>
                 Add <Price as="span" amount={progress.remainingCents} />{' '}
                 more for free shipping.
                </>
            )}
            </p>
            <div
            aria-label="Progress towards free shipping"
            aria-valuemax={100}
            aria-valuemin={0}
            aria-valuenow={percent}
            className="mt-2 h-1.5 w-full overflow-hidden rounded bg-primary/10"
            role="progressbar"
            >
              <div className="h-full rounded bg-primary" style={{ width: `${percent}%` }} />
            </div>

            <p className="mt-2 text-xs text-primary/50">
            Shipping is <Price as="span" amount={flatShippingCents} /> 
            , free from{' '}
            <Price as="span" amount={thresholdCents} />
            , after any discount code.
            </p>
        </div>
    )
}