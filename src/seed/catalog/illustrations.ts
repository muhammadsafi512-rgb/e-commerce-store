/**
 * Product illustrations for the seed catalog (decision #51).
 *
 * Draws a soft studio picture of a ceramic piece and returns it as a PNG `Buffer`. It needs no
 * network, no image library and no files: a tiny software renderer (lathe profile, simple lighting,
 * 3x3 anti-aliasing) plus a PNG encoder built on Node's zlib. The same input always gives the same
 * bytes, so re-running the seed uploads identical pictures.
 *
 * Pure: no database, no Payload. They are placeholders to be swapped for real photos in the admin.
 */
import { deflateSync } from 'node:zlib'

export type IllustrationShape = 'bowl' | 'jar' | 'mug' | 'cup' | 'plant-pot' | 'plate' | 'vase' | 'bud-vase'

export type IllustrationSpec = {
  /** Page colour behind the piece, `#rrggbb`. */
  background: string
  /** Colour of the unglazed clay at the foot, `#rrggbb`. Omit for a fully glazed piece. */
  foot?: string
  /** Main glaze colour, `#rrggbb`. */
  glaze: string
  /** Pixels per side. Default 640. */
  size?: number
  /** Scales the piece (1 = normal). Used to tell sizes apart. */
  scale?: number
  shape: IllustrationShape
  /** Share of speckled pixels, 0 to 0.2. Default 0. */
  speckle?: number
}

type Rgb = [number, number, number]

type Vessel = {
  bottomY: number
  closed: boolean
  /** Opening ellipse height as a share of its width. */
  ratio: number
  /** Depth of the inside: 'deep' is dark, 'shallow' is a plate. */
  shallow?: boolean
  /** Control points [t, radius], t from 0 (foot) to 1 (rim). */
  profile: [number, number][]
  topY: number
  /** Inner well of a plate, as a share of the rim width. */
  well?: number
}

type Handle = { cy: number; inner: number; outer: number; side: number }
type Leaf = { angle: number; length: number; shade: number; width: number }

const CX = 0.5

const toRgb = (hex: string): Rgb => {
  const clean = /^#[0-9a-fA-F]{6}$/.test(hex) ? hex.slice(1) : '808080'

  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ]
}

const clamp = (value: number, min: number, max: number): number =>
  Math.min(max, Math.max(min, value))

/** Radius at height `t` (0..1): a smooth curve (cubic Hermite) through the control points. */
const radiusAt = (profile: [number, number][], t: number): number => {
  const first = profile[0]
  const last = profile[profile.length - 1]

  if (!first || !last) return 0
  if (t <= first[0]) return first[1]
  if (t >= last[0]) return last[1]

  const slope = (i: number): number => {
    const before = profile[Math.max(0, i - 1)]
    const after = profile[Math.min(profile.length - 1, i + 1)]

    if (!before || !after || after[0] === before[0]) return 0

    return (after[1] - before[1]) / (after[0] - before[0])
  }

  for (let i = 1; i < profile.length; i += 1) {
    const a = profile[i - 1]
    const b = profile[i]

    if (a && b && t <= b[0]) {
      const span = b[0] - a[0]
      const u = span > 0 ? (t - a[0]) / span : 1
      const u2 = u * u
      const u3 = u2 * u

      return Math.max(
        0.005,
        (2 * u3 - 3 * u2 + 1) * a[1] +
          (u3 - 2 * u2 + u) * span * slope(i - 1) +
          (-2 * u3 + 3 * u2) * b[1] +
          (u3 - u2) * span * slope(i),
      )
    }
  }

  return last[1]
}

/** Deterministic noise in [0, 1) for a grid cell. */
const hash = (x: number, y: number): number => {
  let h = Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)

  h = Math.imul(h ^ (h >>> 13), 1274126177)
  h ^= h >>> 16

  return (h >>> 0) / 4294967296
}

const mul = (color: Rgb, k: number): Rgb => [color[0] * k, color[1] * k, color[2] * k]

const mix = (a: Rgb, b: Rgb, k: number): Rgb => [
  a[0] + (b[0] - a[0]) * k,
  a[1] + (b[1] - a[1]) * k,
  a[2] + (b[2] - a[2]) * k,
]

type Layout = {
  handle?: Handle
  leaves?: Leaf[]
  soil?: boolean
  vessels: Vessel[]
}

const layoutFor = (shape: IllustrationShape, scale: number): Layout => {
  const s = scale
  const sc = (profile: [number, number][]): [number, number][] =>
    profile.map(([t, r]) => [t, r * s])
  // Pieces stand on the same line, so a smaller piece is shorter, not lower.
  const stand = 0.8
  const up = (height: number): { bottomY: number; topY: number } => ({
    bottomY: stand,
    topY: stand - height * s,
  })

  switch (shape) {
    case 'mug':
      return {
        handle: { cy: stand - 0.19 * s, inner: 0.055 * s, outer: 0.105 * s, side: 1 },
        vessels: [
          {
            ...up(0.36),
            closed: false,
            profile: sc([[0, 0.165], [1, 0.19]]),
            ratio: 0.2,
          },
        ],
      }
    case 'cup':
      return {
        handle: { cy: stand - 0.13 * s, inner: 0.035 * s, outer: 0.07 * s, side: 1 },
        vessels: [
          {
            ...up(0.26),
            closed: false,
            profile: sc([[0, 0.1], [0.5, 0.15], [1, 0.17]]),
            ratio: 0.2,
          },
        ],
      }
    case 'bowl':
      return {
        vessels: [
          {
            ...up(0.3),
            closed: false,
            profile: sc([[0, 0.1], [0.4, 0.2], [0.8, 0.275], [1, 0.295]]),
            ratio: 0.26,
          },
        ],
      }
    case 'plate':
      return {
        vessels: [
          {
            ...up(0.05),
            closed: false,
            profile: sc([[0, 0.28], [1, 0.37]]),
            ratio: 0.3,
            shallow: true,
            well: 0.66,
          },
        ],
      }
    case 'vase':
      return {
        vessels: [
          {
            ...up(0.66),
            closed: false,
            profile: sc([[0, 0.1], [0.22, 0.17], [0.5, 0.2], [0.75, 0.12], [0.9, 0.075], [1, 0.09]]),
            ratio: 0.22,
          },
        ],
      }
    case 'bud-vase':
      return {
        vessels: [
          {
            ...up(0.46),
            closed: false,
            profile: sc([[0, 0.07], [0.3, 0.125], [0.5, 0.125], [0.78, 0.04], [0.92, 0.033], [1, 0.05]]),
            ratio: 0.24,
          },
        ],
      }
    case 'plant-pot':
      return {
        leaves: [
          { angle: -0.9, length: 0.26 * s, shade: 0.9, width: 0.05 * s },
          { angle: -0.4, length: 0.33 * s, shade: 1.05, width: 0.055 * s },
          { angle: 0.05, length: 0.38 * s, shade: 0.8, width: 0.055 * s },
          { angle: 0.5, length: 0.31 * s, shade: 1, width: 0.05 * s },
          { angle: 0.95, length: 0.25 * s, shade: 0.88, width: 0.05 * s },
        ],
        soil: true,
        vessels: [
          {
            ...up(0.26),
            closed: false,
            profile: sc([[0, 0.14], [1, 0.21]]),
            ratio: 0.22,
          },
        ],
      }
    case 'jar': {
      const base = up(0.17)
      const lidTop = base.topY - 0.07 * s
      const knobTop = lidTop - 0.035 * s

      return {
        vessels: [
          { ...base, closed: true, profile: sc([[0, 0.2], [1, 0.2]]), ratio: 0.2 },
          {
            bottomY: base.topY,
            closed: true,
            profile: sc([[0, 0.208], [0.2, 0.21], [1, 0.16]]),
            ratio: 0.2,
            topY: lidTop,
          },
          {
            bottomY: lidTop,
            closed: true,
            profile: sc([[0, 0.032], [1, 0.032]]),
            ratio: 0.3,
            topY: knobTop,
          },
        ],
      }
    }
  }
}

/** Colour of the pixel at (x, y), both 0..1, or null for plain background. */
const makeSampler = (spec: IllustrationSpec, size: number) => {
  const scale = clamp(spec.scale ?? 1, 0.4, 1.4)
  const layout = layoutFor(spec.shape, scale)
  const glaze = toRgb(spec.glaze)
  const foot = spec.foot ? toRgb(spec.foot) : null
  const background = toRgb(spec.background)
  const speckle = clamp(spec.speckle ?? 0, 0, 0.2)
  const soil: Rgb = [58, 44, 36]
  const first = layout.vessels[0]
  const standY = first ? first.bottomY : 0.8
  const widest = Math.max(...layout.vessels.flatMap((v) => v.profile.map(([, r]) => r)))
  const soilVisible = layout.soil === true

  const speckled = (x: number, y: number, color: Rgb, ink: Rgb = [70, 56, 46]): Rgb =>
    speckle > 0 && hash(Math.floor((x * size) / 1.6), Math.floor((y * size) / 1.6)) < speckle
      ? mix(color, ink, 0.38)
      : color

  const backgroundAt = (x: number, y: number): Rgb => {
    const d = Math.hypot(x - 0.5, y - 0.52)
    const lift = 1.035 - 0.2 * d * d

    // The table: a slightly deeper band under the line the piece stands on.
    return mul(background, y > standY + 0.015 ? lift * 0.965 : lift)
  }

  const shadowAt = (x: number, y: number, under: Rgb): Rgb => {
    const rx = widest * 1.28
    const ry = rx * 0.17
    const e = Math.hypot((x - CX - 0.012) / rx, (y - standY - 0.004) / ry)

    if (e >= 1) return under

    return mul(under, 1 - 0.3 * Math.pow(1 - e * e, 1.6))
  }

  const bodyColor = (v: Vessel, dx: number, r: number, t: number, x: number, y: number): Rgb => {
    const nx = clamp(dx / r, -1, 1)
    const light = 0.55 + 0.45 * (0.65 * Math.sqrt(1 - nx * nx) - 0.55 * nx)
    const shade = clamp(light, 0.34, 1.08) * (0.9 + 0.1 * t)
    const wave = 0.02 * Math.sin(dx * 34 + 1.3)
    const onFoot = foot !== null && !v.closed && t < 0.1 + wave
    const base = onFoot && foot ? foot : glaze
    const gloss = onFoot ? 0.05 : 0.26
    const spec = gloss * Math.exp(-Math.pow((nx + 0.46) / 0.11, 2))
    const lit = mul(base, shade)

    return speckled(x, y, [
      Math.min(255, lit[0] + 255 * spec),
      Math.min(255, lit[1] + 255 * spec),
      Math.min(255, lit[2] + 255 * spec),
    ])
  }

  const topColor = (v: Vessel, ex: number, ey: number, x: number, y: number): Rgb | null => {
    const e = Math.hypot(ex, ey)

    if (e > 1) return null

    // Rim: a thin lit band around the opening.
    if (e > 0.9) return speckled(x, y, mul(glaze, 1.08))

    if (v.closed) {
      return speckled(x, y, mul(glaze, 1.02 + 0.1 * -ey - 0.05 * ex))
    }

    const wellEdge = v.well ?? 0

    if (v.shallow && wellEdge > 0) {
      // A plate: the flat rim, then a gently dished well.
      const w = e / 0.9 / wellEdge

      if (w < 1) {
        const k = w > 0.94 ? 0.82 : 0.95 + 0.07 * -ey
        return speckled(x, y, mul(glaze, k))
      }

      return speckled(x, y, mul(glaze, 1.04 + 0.04 * -ey))
    }

    if (soilVisible) return mul(soil, 0.85 + 0.25 * -ey)

    // The inside of a deep piece: lit back wall, dark floor in front.
    return speckled(x, y, mul(glaze, clamp(0.5 + 0.28 * -ey, 0.3, 0.8)))
  }

  const leafAt = (x: number, y: number): Rgb | null => {
    const top = first ? first.topY : 0.5

    for (const leaf of layout.leaves ?? []) {
      const px = x - CX
      const py = top - y
      const cos = Math.cos(leaf.angle)
      const sin = Math.sin(leaf.angle)
      // u runs up the leaf, v across it.
      const u = px * sin + py * cos
      const v = px * cos - py * sin
      const bend = 0.18 * leaf.angle * u * u / Math.max(leaf.length, 0.01)

      if (u < 0 || u > leaf.length) continue

      const half = leaf.width * Math.pow(Math.sin((Math.PI * u) / leaf.length), 0.8)

      if (Math.abs(v - bend) <= half) {
        const rib = Math.abs(v - bend) < 0.004 ? 1.12 : 1
        const green: Rgb = [70, 118, 84]

        return mul(green, leaf.shade * rib * (0.82 + 0.3 * (u / leaf.length)))
      }
    }

    return null
  }

  const handleAt = (x: number, y: number): Rgb | null => {
    const h = layout.handle

    if (!h || !first) return null

    const rimAtY = radiusAt(first.profile, clamp((first.bottomY - h.cy) / (first.bottomY - first.topY), 0, 1))
    const hx = CX + h.side * (rimAtY + h.outer * 0.55)
    const d = Math.hypot(x - hx, (y - h.cy) / 1.12)

    if (d < h.inner || d > h.outer) return null
    if (h.side * (x - CX) < rimAtY - 0.01) return null

    const mid = (h.inner + h.outer) / 2
    const half = (h.outer - h.inner) / 2
    const k = 0.74 + 0.26 * Math.cos(((d - mid) / half) * (Math.PI / 2))

    return speckled(x, y, mul(glaze, k * 0.92))
  }

  return (x: number, y: number): Rgb => {
    let color = backgroundAt(x, y)

    color = shadowAt(x, y, color)

    const handle = handleAt(x, y)

    if (handle) color = handle

    for (const v of layout.vessels) {
      const h = v.bottomY - v.topY
      const dx = x - CX
      const r0 = radiusAt(v.profile, 0)
      const frontBottom = v.bottomY + r0 * v.ratio * Math.sqrt(Math.max(0, 1 - (dx / r0) * (dx / r0)))

      if (y >= v.topY && y <= frontBottom) {
        const t = clamp((v.bottomY - y) / h, 0, 1)
        const r = radiusAt(v.profile, t)

        if (Math.abs(dx) <= r) color = bodyColor(v, dx, r, t, x, y)
      }

      const rTop = radiusAt(v.profile, 1)
      const ry = rTop * v.ratio
      const top = topColor(v, dx / rTop, (y - v.topY) / ry, x, y)

      if (top) color = top
    }

    const leaf = leafAt(x, y)

    if (leaf) color = leaf

    return color
  }
}

/** CRC-32 table for PNG chunks. */
const CRC_TABLE = (() => {
  const table = new Uint32Array(256)

  for (let n = 0; n < 256; n += 1) {
    let c = n

    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1

    table[n] = c >>> 0
  }

  return table
})()

const crc32 = (bytes: Buffer): number => {
  let c = 0xffffffff

  for (const byte of bytes) c = (CRC_TABLE[(c ^ byte) & 0xff] ?? 0) ^ (c >>> 8)

  return (c ^ 0xffffffff) >>> 0
}

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const length = Buffer.alloc(4)
  const crc = Buffer.alloc(4)

  length.writeUInt32BE(data.length)
  crc.writeUInt32BE(crc32(body))

  return Buffer.concat([length, body, crc])
}

/** Encodes 8-bit RGB pixels (row after row) as a PNG. */
export const encodePng = (width: number, height: number, rgb: Uint8Array): Buffer => {
  const stride = width * 3
  const raw = Buffer.alloc((stride + 1) * height)

  for (let y = 0; y < height; y += 1) {
    const row = y * (stride + 1)

    raw[row] = 0
    Buffer.from(rgb.buffer, rgb.byteOffset + y * stride, stride).copy(raw, row + 1)
  }

  const header = Buffer.alloc(13)

  header.writeUInt32BE(width, 0)
  header.writeUInt32BE(height, 4)
  header[8] = 8 // bit depth
  header[9] = 2 // colour type: RGB

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', header),
    chunk('IDAT', deflateSync(raw, { level: 6 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

/** Draws one illustration and returns it as a square PNG. Deterministic. */
export const renderIllustration = (spec: IllustrationSpec): Buffer => {
  const size = clamp(Math.floor(spec.size ?? 640), 16, 2048)
  const sample = makeSampler(spec, size)
  const pixels = new Uint8Array(size * size * 3)
  const grid = 3

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      let r = 0
      let g = 0
      let b = 0

      for (let sy = 0; sy < grid; sy += 1) {
        for (let sx = 0; sx < grid; sx += 1) {
          const color = sample((px + (sx + 0.5) / grid) / size, (py + (sy + 0.5) / grid) / size)

          r += color[0]
          g += color[1]
          b += color[2]
        }
      }

      const at = (py * size + px) * 3
      const n = grid * grid

      pixels[at] = clamp(Math.round(r / n), 0, 255)
      pixels[at + 1] = clamp(Math.round(g / n), 0, 255)
      pixels[at + 2] = clamp(Math.round(b / n), 0, 255)
    }
  }

  return encodePng(size, size, pixels)
}