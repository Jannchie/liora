// Depth-map post-processing for parallax: snaps depth edges to the photo's
// edges and turns soft occlusion ramps into steps, so a displaced subject does
// not drag a stretched or ghosted outline behind it.
//
// Adapted from img-auto-parallax (MIT, Anthony Fu): the CPU twin of its
// upsample-depth / close-depth / sharpen-depth shaders.
//
// Every array is row-major, `width * height` long. Nearness is 0..1, 1 = nearest.

/** Min-max normalise a relative inverse-depth map (larger = nearer) into 0..1 nearness. */
export function normalizeNearness(raw: ArrayLike<number>): Float32Array {
  const out = new Float32Array(raw.length)
  let lo = Infinity
  let hi = -Infinity
  for (let i = 0; i < raw.length; i++) {
    const value = raw[i]!
    if (Number.isNaN(value)) {
      continue
    }
    if (value < lo) {
      lo = value
    }
    if (value > hi) {
      hi = value
    }
  }
  const span = hi - lo
  if (!(span > 0)) {
    return out
  }
  for (let i = 0; i < raw.length; i++) {
    const value = raw[i]!
    out[i] = Number.isNaN(value) ? 0 : (value - lo) / span
  }
  return out
}

const JBF_SIGMA_RANGE = 0.08 * 255

/**
 * Joint bilateral filter guided by the photo's RGB: depth is averaged only
 * across pixels of similar colour, so the soft edges a bilinear upsample leaves
 * behind collapse onto the photo's own edges.
 */
export function jointBilateralFilter(
  nearness: Float32Array,
  rgb: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
  radius: number,
): Float32Array {
  const out = new Float32Array(nearness.length)
  const sigmaSpace = Math.max(1, radius / 1.5)
  const spaceWeights: number[] = []
  for (let dy = -radius; dy <= radius; dy++) {
    for (let dx = -radius; dx <= radius; dx++) {
      spaceWeights.push(Math.exp(-(dx * dx + dy * dy) / (2 * sigmaSpace * sigmaSpace)))
    }
  }
  const rangeDenominator = 2 * JBF_SIGMA_RANGE * JBF_SIGMA_RANGE
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const r = rgb[index * 3]!
      const g = rgb[index * 3 + 1]!
      const b = rgb[index * 3 + 2]!
      let sum = 0
      let weight = 0
      let k = 0
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(height - 1, Math.max(0, y + dy))
        for (let dx = -radius; dx <= radius; dx++, k++) {
          const xx = Math.min(width - 1, Math.max(0, x + dx))
          const j = yy * width + xx
          const cr = rgb[j * 3]! - r
          const cg = rgb[j * 3 + 1]! - g
          const cb = rgb[j * 3 + 2]! - b
          const w = spaceWeights[k]! * Math.exp(-(cr * cr + cg * cg + cb * cb) / rangeDenominator) + 1e-6
          sum += nearness[j]! * w
          weight += w
        }
      }
      out[index] = sum / weight
    }
  }
  return out
}

function morph(source: Float32Array, width: number, height: number, radius: number, dilate: boolean): Float32Array {
  const out = new Float32Array(source.length)
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let value = source[y * width + x]!
      for (let dy = -radius; dy <= radius; dy++) {
        const yy = Math.min(height - 1, Math.max(0, y + dy))
        for (let dx = -radius; dx <= radius; dx++) {
          // A disc, so diagonal edges are treated like straight ones.
          if (dx * dx + dy * dy > radius * radius) {
            continue
          }
          const xx = Math.min(width - 1, Math.max(0, x + dx))
          const n = source[yy * width + xx]!
          value = dilate ? Math.max(value, n) : Math.min(value, n)
        }
      }
      out[y * width + x] = value
    }
  }
  return out
}

/**
 * Morphological closing (dilate, then erode): fills thin far-depth slivers that
 * cut into a near surface — feathered roof edges, gaps in hair — without growing
 * the surface. Left alone they keep the near colour but the far depth, and stay
 * behind as a ghost outline when the surface moves.
 */
export function closeNearness(nearness: Float32Array, width: number, height: number, radius: number): Float32Array {
  if (radius <= 0) {
    return nearness
  }
  return morph(morph(nearness, width, height, radius, true), width, height, radius, false)
}

const SHARPEN_RADIUS = 4
/** Local nearness range above which a window counts as an occlusion edge. */
const SHARPEN_THRESHOLD = 0.15
/** Fraction of the local range above the far extreme that already counts as near. */
const SHARPEN_NEAR_BIAS = 0.3

/**
 * Turns occlusion-edge ramps into steps. Where a small window spans a large
 * depth range, each pixel snaps to one of the local extremes, leaning to the
 * near side (an edge pixel moving with the subject is invisible; one left
 * behind draws an outline). The near side then grows by `grow` px. Gentle
 * slopes, like a receding floor, are left alone.
 */
export function sharpenNearness(nearness: Float32Array, width: number, height: number, grow: number): Float32Array {
  const out = new Float32Array(nearness.length)
  const at = (x: number, y: number): number =>
    nearness[Math.min(height - 1, Math.max(0, y)) * width + Math.min(width - 1, Math.max(0, x))]!
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const index = y * width + x
      const n = nearness[index]!
      let lo = n
      let hi = n
      // A plus-shaped window: cheap, and enough to find the two sides of an edge.
      for (let k = -SHARPEN_RADIUS; k <= SHARPEN_RADIUS; k++) {
        const a = at(x + k, y)
        const b = at(x, y + k)
        lo = Math.min(lo, a, b)
        hi = Math.max(hi, a, b)
      }
      if (hi - lo < SHARPEN_THRESHOLD) {
        out[index] = n
        continue
      }
      const nearFrom = lo + (hi - lo) * SHARPEN_NEAR_BIAS
      if (n >= nearFrom) {
        out[index] = hi
        continue
      }
      let joinsNear = false
      for (let dy = -grow; dy <= grow && !joinsNear; dy++) {
        for (let dx = -grow; dx <= grow; dx++) {
          if (dx * dx + dy * dy > grow * grow) {
            continue
          }
          if (at(x + dx, y + dy) >= nearFrom) {
            joinsNear = true
            break
          }
        }
      }
      out[index] = joinsNear ? hi : lo
    }
  }
  return out
}

/** The full refinement chain, with radii scaled to the map's size. */
export function refineNearness(
  nearness: Float32Array,
  rgb: Uint8Array | Uint8ClampedArray,
  width: number,
  height: number,
): Float32Array {
  const longSide = Math.max(width, height)
  const filtered = jointBilateralFilter(nearness, rgb, width, height, Math.max(1, Math.round(longSide / 340)))
  const closed = closeNearness(filtered, width, height, Math.max(1, Math.round(longSide / 512)))
  return sharpenNearness(closed, width, height, Math.min(4, Math.max(1, Math.round(longSide / 768))))
}

/** Nearness to 8-bit grayscale bytes. */
export function nearnessToGray(nearness: Float32Array): Uint8Array {
  const out = new Uint8Array(nearness.length)
  for (let i = 0; i < nearness.length; i++) {
    out[i] = Math.round(Math.min(1, Math.max(0, nearness[i]!)) * 255)
  }
  return out
}
