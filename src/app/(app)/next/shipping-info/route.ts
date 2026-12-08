import configPromise from "@payload-config"
import { getPayload } from "payload"

import { getShippingSettings } from "@/pricing/getShippingSettings"

/**
 * Public, read-only: the two shipping numbers shoppers are shown before payment (flat rate and
 * free-shipping threshold). Used by the cart and checkout notice (decision #49).
 *
 * The `site-settings` global is admin-only, so this route reads it on the server and returns
 * ONLY those two numbers. Never return the whole document (it also holds the store name and may
 * get more fields). Display only: checkout recalculates shipping on the server (decision #41).
 *
 * Not cached, so a change in the admin shows up on the next request. If the settings are
 * missing or invalid the route answers 503 and the notice stays hidden; checkout itself
 * still fails closed on its own.
 */

export const dynamic = "force-dynamic"

const headers = { "Cache-Control": "no-store" }

export async function GET(): Promise<Response> {
    try {
        const Payload = await getPayload({config: configPromise})
        const { flatShippingCents, freeShippingThresholdCents } = await getShippingSettings(Payload)

        return Response.json({ flatShippingCents, freeShippingThresholdCents }, { headers })
    } catch (error) {
        console.error('Shipping info unavailable:', error)

        return Response.json({ available: false }, { status: 503, headers })
    }
}