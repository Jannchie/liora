import { describe, expect, it } from 'vitest'
import {
  closeNearness,
  jointBilateralFilter,
  nearnessToGray,
  normalizeNearness,
  refineNearness,
  sharpenNearness,
} from '../../../server/utils/depth-refine'

/** A `width`-wide row map: column x has value `values[x]`, repeated over `height` rows. */
function columns(values: number[], height: number): Float32Array {
  const out = new Float32Array(values.length * height)
  for (let y = 0; y < height; y++) {
    out.set(values, y * values.length)
  }
  return out
}

describe('normalize nearness', () => {
  it('maps the range onto 0..1, keeping larger = nearer', () => {
    expect([...normalizeNearness([2, 4, 6])]).toEqual([0, 0.5, 1])
  })

  it('returns zeros for a flat map and skips nan values', () => {
    expect([...normalizeNearness([3, 3])]).toEqual([0, 0])
    expect([...normalizeNearness([Number.NaN, 0, 10])]).toEqual([0, 0, 1])
  })
})

describe('joint bilateral filter', () => {
  it('does not average depth across a colour edge', () => {
    // Left half dark and far, right half bright and near; the depth ramp is
    // offset by one pixel from the colour edge.
    const width = 8
    const height = 3
    const nearness = columns([0, 0, 0, 0.3, 0.7, 1, 1, 1], height)
    const rgb = new Uint8Array(width * height * 3)
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        rgb.fill(x < 4 ? 0 : 255, (y * width + x) * 3, (y * width + x) * 3 + 3)
      }
    }
    const filtered = jointBilateralFilter(nearness, rgb, width, height, 2)
    const row = [...filtered.subarray(width, width * 2)]
    // Pixels on the dark side stay far, pixels on the bright side stay near.
    expect(Math.max(...row.slice(0, 4))).toBeLessThan(0.15)
    expect(Math.min(...row.slice(4))).toBeGreaterThan(0.85)
  })
})

describe('close nearness', () => {
  it('fills a thin far sliver inside a near surface', () => {
    const nearness = columns([1, 1, 1, 0, 1, 1, 1], 5)
    const closed = closeNearness(nearness, 7, 5, 1)
    expect(closed[2 * 7 + 3]).toBe(1)
  })

  it('leaves a wide far region alone', () => {
    const nearness = columns([1, 1, 0, 0, 0, 0, 0, 1, 1], 5)
    const closed = closeNearness(nearness, 9, 5, 1)
    expect(closed[2 * 9 + 4]).toBe(0)
  })
})

describe('sharpen nearness', () => {
  it('snaps an occlusion ramp to its two sides', () => {
    const values = [0, 0, 0, 0, 0.25, 0.5, 0.75, 1, 1, 1, 1]
    const out = sharpenNearness(columns(values, 3), values.length, 3, 0)
    const row = [...out.subarray(values.length, values.length * 2)]
    for (const value of row) {
      expect(value === 0 || value === 1).toBe(true)
    }
    // The snap leans to the near side.
    expect(row[5]).toBe(1)
  })

  it('keeps gentle slopes', () => {
    const values = Array.from({ length: 20 }, (_, x) => x * 0.01)
    const out = sharpenNearness(columns(values, 3), values.length, 3, 1)
    expect([...out.subarray(20, 40)]).toEqual([...new Float32Array(values)])
  })
})

describe('refine and encode', () => {
  it('keeps the map size and range', () => {
    const width = 16
    const height = 12
    const nearness = new Float32Array(width * height).map((_, i) => (i % width) / (width - 1))
    const rgb = new Uint8Array(width * height * 3).fill(128)
    const refined = refineNearness(nearness, rgb, width, height)
    expect(refined).toHaveLength(width * height)
    expect(Math.min(...refined)).toBeGreaterThanOrEqual(0)
    expect(Math.max(...refined)).toBeLessThanOrEqual(1)
  })

  it('encodes nearness as clamped 8-bit gray', () => {
    expect([...nearnessToGray(new Float32Array([-1, 0, 0.5, 1, 2]))]).toEqual([0, 0, 128, 255, 255])
  })
})
