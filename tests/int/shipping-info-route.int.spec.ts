import { beforeEach, describe, expect, it, vi } from 'vitest'

// The route only needs `findGlobal`, so Payload and its config are replaced by a fake.
const findGlobal = vi.fn()

vi.mock('@payload-config', () => ({ default: Promise.resolve({}) }))
vi.mock('payload', () => ({ getPayload: async () => ({ findGlobal }) }))

import { GET } from '@/app/(app)/next/shipping-info/route'

describe('GET /next/shipping-info', () => {
  beforeEach(() => {
    findGlobal.mockReset()
    vi.spyOn(console, 'error').mockImplementation(() => undefined)
  })

  it('returns only the two shipping numbers, never the rest of the document', async () => {
    findGlobal.mockResolvedValue({
      flatShippingCents: 599,
      freeShippingThresholdCents: 7500,
      id: 1,
      storeName: 'Secret store name',
      updatedAt: '2026-12-01T00:00:00.000Z',
    })

    const response = await GET()

    expect(response.status).toBe(200)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
    expect(await response.json()).toEqual({
      flatShippingCents: 599,
      freeShippingThresholdCents: 7500,
    })
  })

  it('reads the global with access override and no relationships', async () => {
    findGlobal.mockResolvedValue({ flatShippingCents: 599, freeShippingThresholdCents: 7500 })

    await GET()

    expect(findGlobal).toHaveBeenCalledWith(
      expect.objectContaining({ depth: 0, overrideAccess: true, slug: 'site-settings' }),
    )
  })

  it('answers 503 when the settings are invalid', async () => {
    findGlobal.mockResolvedValue({ flatShippingCents: null, freeShippingThresholdCents: 7500 })

    const response = await GET()

    expect(response.status).toBe(503)
    expect(await response.json()).toEqual({ available: false })
  })

  it('answers 503 when the database read fails', async () => {
    findGlobal.mockRejectedValue(new Error('connection refused'))

    const response = await GET()

    expect(response.status).toBe(503)
    expect(response.headers.get('Cache-Control')).toBe('no-store')
  })
})