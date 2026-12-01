import { describe, expect, it } from 'vitest'
import { DEPTH_MAP_VERSION, hasCurrentDepthMap, supportsParallax } from '../../shared/utils/depth-map'

describe('depth map version helpers', () => {
  it('treats a map without a version as the legacy pipeline', () => {
    const legacy = { depthMapUrl: 'https://cdn.test/depth.webp' }
    expect(hasCurrentDepthMap(legacy)).toBe(false)
    expect(supportsParallax(legacy)).toBe(false)
  })

  it('accepts maps from the current pipeline', () => {
    const current = { depthMapUrl: 'https://cdn.test/depth.png', depthMapVersion: DEPTH_MAP_VERSION }
    expect(hasCurrentDepthMap(current)).toBe(true)
    expect(supportsParallax(current)).toBe(true)
  })

  it('needs a depth map url', () => {
    expect(hasCurrentDepthMap({ depthMapUrl: '  ', depthMapVersion: DEPTH_MAP_VERSION })).toBe(false)
    expect(supportsParallax({ depthMapVersion: DEPTH_MAP_VERSION })).toBe(false)
  })
})
