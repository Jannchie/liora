/**
 * Version of the depth-map pipeline. Bump it when the model or the refinement
 * changes, so `backfill:depth` and the admin "missing depth" count pick the
 * stale maps up for regeneration.
 *
 * 1 (implicit, absent): DPT-Hybrid MiDaS, estimated in the admin's browser, lossy WebP.
 * 2: Depth Anything V2 small, estimated on the server, edge-refined, lossless PNG.
 */
export const DEPTH_MAP_VERSION = 2

/** Maps from this version on have edges sharp enough for parallax. */
export const PARALLAX_MIN_DEPTH_MAP_VERSION = 2

interface DepthMapFields {
  depthMapUrl?: unknown
  depthMapVersion?: unknown
}

function hasDepthMapUrl(metadata: DepthMapFields): boolean {
  return typeof metadata.depthMapUrl === 'string' && metadata.depthMapUrl.trim().length > 0
}

function depthMapVersionOf(metadata: DepthMapFields): number {
  return typeof metadata.depthMapVersion === 'number' && Number.isFinite(metadata.depthMapVersion)
    ? metadata.depthMapVersion
    : 1
}

/** True when the file has a depth map from the current pipeline. */
export function hasCurrentDepthMap(metadata: DepthMapFields): boolean {
  return hasDepthMapUrl(metadata) && depthMapVersionOf(metadata) >= DEPTH_MAP_VERSION
}

/** True when the file's depth map is good enough to drive parallax. */
export function supportsParallax(metadata: DepthMapFields): boolean {
  return hasDepthMapUrl(metadata) && depthMapVersionOf(metadata) >= PARALLAX_MIN_DEPTH_MAP_VERSION
}
