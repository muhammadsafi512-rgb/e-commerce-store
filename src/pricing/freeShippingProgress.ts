/**
 * What to tell a shopper about free shipping, from the cart subtotal and the shipping
 * settings. Pure: no database, no React, never throws. All amounts are whole cents.
 *
 * DISPLAY ONLY. The amount charged is always calculated by the server at checkout
 * (`calculateShipping`, decision #41), and that is compared with the subtotal AFTER any
 * discount code. A cart has no discount code yet, so "remaining" is an estimate: a code
 * can make an order that looks free-shipping-eligible fall under the threshold. The
 * wording in the UI says so. The free-or-not rule below is the same as the server's
 * (at or above the threshold is free) and the tests compare the two.
 *
 * Kinds:
 * - `unavailable`: settings or subtotal are missing or invalid. Show nothing.
 * - `always_free`: flat shipping is 0, so every order ships free.
 * - `free`: the subtotal has reached the threshold.
 * - `remaining`: the subtotal is under the threshold; `remainingCents` is how much is missing.
 */
import { isWholeCents, type ShippingSettings } from './shippingSettings'

export type FreeShippingProgress =
    | {
        flatShippingCents: number
        kind: 'free'
        percent: 100
        thresholdCents: number
    }
    | {
        flatShippingCents: number
        kind: 'remaining'
        percent: number
        remainingCents: number
        thresholdCents: number
    }
    | {  kind: 'always_free'}
    | {  kind: 'unavailable'}

    export const freeShippingProgress = (input: {
        /** Cart subtotal in cents, before any discount code. */
        subtotal: unknown
        settings: null | ShippingSettings | undefined
    }): FreeShippingProgress => {
        const { subtotal, settings } = input

        if (typeof subtotal !== 'number' || !Number.isSafeInteger(subtotal) || subtotal < 0 ) {
            return { kind: 'unavailable' }
        }

        if (typeof settings !== 'object' || 
            settings === null || 
            !isWholeCents(settings.flatShippingCents, 0) || 
            !isWholeCents(settings.freeShippingThresholdCents, 1)
        ) {
            return { kind: 'unavailable' }
        }

        const { flatShippingCents, freeShippingThresholdCents: thresholdCents } = settings

        if (flatShippingCents === 0) return { kind: 'always_free' }

        if (subtotal >= thresholdCents) {
            return { flatShippingCents, kind: 'free', percent: 100, thresholdCents }
        }

        return {
            flatShippingCents,
            kind: 'remaining',
            // Rounded down so the bar never shows 100% before the threshold is reached.
            percent: Math.floor((subtotal / thresholdCents) * 100),
            remainingCents: thresholdCents - subtotal,
            thresholdCents,
        }
    }