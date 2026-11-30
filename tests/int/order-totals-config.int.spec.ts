import { getPayload, type Payload } from 'payload'
import config from '@/payload.config'
import { describe, it, beforeAll, expect } from 'vitest'

import { copyPricingToOrder } from '@/collections/Orders/copyPricingToOrder'
import { flagOrderTotalMismatch } from '@/collections/Orders/flagOrderTotalMismatch'
import { snapshotOrderItems } from '@/collections/Orders/snapshotOrderItems'
import { flagOversoldOrder } from '@/collections/Transactions/flagOversoldOrder'

let payload: Payload

const hooksOf = (slug: 'orders' | 'transactions') => (payload.collections[slug].config as any).hooks
const fieldsOf = (slug: 'orders' | 'transactions') =>
  (payload.collections[slug].config as any).flattenedFields as any[]

describe('order totals flag wiring (step 6b)', () => {
  beforeAll(async () => {
    payload = await getPayload({ config: await config })
  })

  it('the totals hook is registered once on orders, as a beforeChange hook', () => {
    const hooks: unknown[] = hooksOf('orders').beforeChange

    expect(hooks.filter((hook) => hook === flagOrderTotalMismatch)).toHaveLength(1)
    expect(hooksOf('orders').afterChange ?? []).not.toContain(flagOrderTotalMismatch)
  })

  it('it runs after the snapshot and the breakdown copy, which it needs', () => {
    const hooks: unknown[] = hooksOf('orders').beforeChange
    const snapshot = hooks.indexOf(snapshotOrderItems)
    const pricing = hooks.indexOf(copyPricingToOrder)
    const flag = hooks.indexOf(flagOrderTotalMismatch)

    expect(snapshot).toBeGreaterThanOrEqual(0)
    expect(pricing).toBeGreaterThan(snapshot)
    expect(flag).toBeGreaterThan(pricing)
  })

  it('it is not on transactions, and the oversold hook is still there', () => {
    expect(hooksOf('transactions').beforeChange ?? []).not.toContain(flagOrderTotalMismatch)
    expect(hooksOf('transactions').afterChange).toContain(flagOversoldOrder)
  })

  it('reuses the existing attention fields: no new field on orders for this step', () => {
    const names: string[] = fieldsOf('orders').map((f) => f.name)

    expect(names).toEqual(expect.arrayContaining(['needsAttention', 'attentionReason']))
    expect(names.filter((name) => name === 'needsAttention')).toHaveLength(1)
    expect(names.filter((name) => name === 'attentionReason')).toHaveLength(1)
  })

  it('transactions.items is unchanged: nothing added by this step (settlement compares it to Stripe)', () => {
    const items = fieldsOf('transactions').find((f) => f.name === 'items')
    const names: string[] = (items?.fields ?? []).map((f: any) => f.name)

    expect(names.length).toBeGreaterThan(0)
    for (const name of ['unitPrice', 'productTitle', 'variantTitle', 'sku', 'needsAttention', 'attentionReason']) {
      expect(names).not.toContain(name)
    }
  })
})
