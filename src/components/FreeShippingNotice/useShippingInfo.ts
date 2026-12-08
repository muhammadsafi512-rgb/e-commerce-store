'use client'

import { useEffect, useState } from 'react'

import { parseShippingSettings, type ShippingSettings } from '@/pricing/shippingSettings'

/**
 * Loads the public shipping numbers from `/next/shipping-info` (see that route).
 * Display only. Returns null while loading and when they are unavailable, so the notice
 * simply stays hidden: a missing hint must never get in the way of shopping or checkout.
 *
 * One request is shared by every component that asks within a minute (the cart and the
 * checkout page can both be on screen), and a failed request is not remembered.
 */

const MAX_AGE_MS = 60_000

let cached: null | { at: number; value: Promise<null | ShippingSettings> } = null

const load = (): Promise<null | ShippingSettings> => {
    if (cached && Date.now() - cached.at < MAX_AGE_MS) return cached.value

    const value = fetch('/next/shipping-info', { cache: 'no-store' })
    .then((response) => (response.ok ? response.json() : null))
    // Validated again here: the numbers drive text on screen, so only whole cents are accepted.
    .then((json: unknown) => parseShippingSettings(json))
    .catch(() => null)

    const entry = { at: Date.now(), value }
    cached = entry

    void value.then((result) => {
        if ( result === null && cached === entry) cached = null })

    return value
}

export const useShippingInfo = (): null | ShippingSettings => {
    const [settings, setSettings] = useState<null | ShippingSettings>(null)

    useEffect(() => {
        let cancelled = false

        void load().then((result) => {
            if (!cancelled) setSettings(result)
        })

        return () => {
            cancelled = true
        }
    }, [])

    return settings
    
}