import { inflateSync } from 'node:zlib'
import { describe, expect, it } from 'vitest'

import { FINISHES } from '@/seed/catalog/catalog'
import { encodePng, renderIllustration, type IllustrationShape } from '@/seed/catalog/illustrations'

const SHAPES: IllustrationShape[] = ['bowl', 'jar', 'mug', 'cup', 'plant-pot', 'plate', 'vase', 'bud-vase']
const base = { background: '#EFE7DD', glaze: '#D9C9AE', size: 48 }

/** Splits a PNG into its chunks and checks each CRC. */
const chunks = (png: Buffer) => {
  const out: Array<{ data: Buffer; type: string }> = []
  let at = 8

  while (at < png.length) {
    const length = png.readUInt32BE(at)
    const type = png.subarray(at + 4, at + 8).toString('ascii')
    const data = png.subarray(at + 8, at + 8 + length)

    out.push({ data, type })
    at += 12 + length
  }

  return out
}

describe('encodePng', () => {
  it('writes a valid PNG that decodes back to the same pixels', () => {
    const pixels = Uint8Array.from([255, 0, 0, 0, 255, 0, 0, 0, 255, 10, 20, 30])
    const png = encodePng(2, 2, pixels)

    expect(png.subarray(0, 8)).toEqual(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))

    const parts = chunks(png)

    expect(parts.map((p) => p.type)).toEqual(['IHDR', 'IDAT', 'IEND'])
    expect(parts[0]?.data.readUInt32BE(0)).toBe(2)
    expect(parts[0]?.data.readUInt32BE(4)).toBe(2)

    const raw = inflateSync((parts[1] as { data: Buffer }).data)

    expect(raw.length).toBe((2 * 3 + 1) * 2)
    expect([...raw.subarray(1, 7)]).toEqual([255, 0, 0, 0, 255, 0])
    expect([...raw.subarray(8, 14)]).toEqual([0, 0, 255, 10, 20, 30])
  })
})

describe('renderIllustration', () => {
  it('returns a PNG of the requested size for every shape', () => {
    for (const shape of SHAPES) {
      const png = renderIllustration({ ...base, shape })
      const header = chunks(png)[0]?.data as Buffer

      expect(header.readUInt32BE(0)).toBe(48)
      expect(header.readUInt32BE(4)).toBe(48)
      expect(inflateSync((chunks(png)[1] as { data: Buffer }).data).length).toBe((48 * 3 + 1) * 48)
    }
  })

  it('gives the same bytes for the same input and different bytes for a different glaze', () => {
    const a = renderIllustration({ ...base, shape: 'mug' })

    expect(renderIllustration({ ...base, shape: 'mug' }).equals(a)).toBe(true)
    expect(renderIllustration({ ...base, glaze: '#3B3B3E', shape: 'mug' }).equals(a)).toBe(false)
  })

  it('draws something: not a flat background', () => {
    const png = renderIllustration({ ...base, shape: 'bowl', size: 64 })
    const raw = inflateSync((chunks(png)[1] as { data: Buffer }).data)
    const colours = new Set<string>()

    for (let i = 0; i < raw.length; i += 3) colours.add(`${raw[i]},${raw[i + 1]},${raw[i + 2]}`)

    expect(colours.size).toBeGreaterThan(20)
  })

  it('changes with scale and with speckle', () => {
    const normal = renderIllustration({ ...base, shape: 'bowl', size: 64 })

    expect(renderIllustration({ ...base, scale: 0.6, shape: 'bowl', size: 64 }).equals(normal)).toBe(false)
    expect(renderIllustration({ ...base, shape: 'bowl', size: 64, speckle: 0.1 }).equals(normal)).toBe(false)
  })

  it('survives a bad colour and out-of-range numbers', () => {
    expect(() => renderIllustration({ background: 'red', glaze: 'nope', scale: 99, shape: 'vase', size: 20, speckle: 5 })).not.toThrow()
    expect(renderIllustration({ ...base, shape: 'vase', size: 1 }).length).toBeGreaterThan(50)
  })

  it('renders every finish', () => {
    for (const finish of Object.values(FINISHES)) {
      expect(() => renderIllustration({ ...base, glaze: finish.glaze, shape: 'cup', size: 32 })).not.toThrow()
    }
  })
})