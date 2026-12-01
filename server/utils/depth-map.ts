import type { DepthEstimationPipeline } from '@huggingface/transformers'
import { join } from 'node:path'
import sharp from 'sharp'
import { nearnessToGray, normalizeNearness, refineNearness } from './depth-refine'
import { logger } from './logger'

export const DEPTH_MODEL_NAME = 'onnx-community/depth-anything-v2-small'
/** Long side of the stored map. Depth Anything runs at 518 px internally; the
 * extra resolution is where the photo-guided refinement puts the sharp edges. */
const DEPTH_MAP_LONG_SIDE = 1024

export interface DepthMapImage {
  /** Lossless 8-bit grayscale PNG, near = bright. */
  png: Buffer
  width: number
  height: number
}

let pipelinePromise: Promise<DepthEstimationPipeline> | null = null

function resolveModelCacheDir(): string {
  const configured = process.env.DEPTH_MODEL_CACHE_DIR?.trim()
  return configured && configured.length > 0 ? configured : join(process.cwd(), '.cache', 'models')
}

function getDepthPipeline(): Promise<DepthEstimationPipeline> {
  if (!pipelinePromise) {
    pipelinePromise = (async () => {
      const { env, pipeline } = await import('@huggingface/transformers')
      env.cacheDir = resolveModelCacheDir()
      env.allowLocalModels = false
      // fp32: the q8 build leaves blotches in flat backgrounds, which parallax amplifies.
      return pipeline<'depth-estimation'>('depth-estimation', DEPTH_MODEL_NAME, { dtype: 'fp32' })
    })()
    // Let a failed download be retried by the next request.
    pipelinePromise.catch(() => {
      pipelinePromise = null
    })
  }
  return pipelinePromise
}

// One model, one CPU: estimates run one at a time, in request order.
let queue: Promise<unknown> = Promise.resolve()

function enqueue<T>(task: () => Promise<T>): Promise<T> {
  const job = queue.then(task)
  queue = job.catch(() => null)
  return job
}

async function estimate(image: Buffer): Promise<DepthMapImage> {
  const { data, info } = await sharp(image)
    .rotate()
    .resize(DEPTH_MAP_LONG_SIDE, DEPTH_MAP_LONG_SIDE, { fit: 'inside', withoutEnlargement: true })
    .removeAlpha()
    .toColorspace('srgb')
    .raw()
    .toBuffer({ resolveWithObject: true })
  const { width, height } = info
  const rgb = new Uint8Array(data.buffer, data.byteOffset, data.byteLength)

  const { RawImage } = await import('@huggingface/transformers')
  const depthPipeline = await getDepthPipeline()
  const output = await depthPipeline(new RawImage(new Uint8ClampedArray(rgb), width, height, 3))
  const result = Array.isArray(output) ? output[0] : output
  const predicted = result?.predicted_depth
  if (!predicted) {
    throw new Error('Depth estimation returned no result.')
  }
  const dims = predicted.dims
  const outHeight = dims.at(-2)
  const outWidth = dims.at(-1)
  if (outWidth !== width || outHeight !== height) {
    throw new Error(`Unexpected depth size ${outWidth}x${outHeight}, expected ${width}x${height}.`)
  }

  const nearness = refineNearness(normalizeNearness(predicted.data as Float32Array), rgb, width, height)
  const png = await sharp(Buffer.from(nearnessToGray(nearness)), { raw: { width, height, channels: 1 } })
    .png({ compressionLevel: 9, adaptiveFiltering: true })
    .toBuffer()
  return { png, width, height }
}

/**
 * Estimate a parallax-ready depth map for a photo (any format sharp reads).
 * Runs on the CPU; calls are serialised so concurrent uploads queue up instead
 * of competing for cores and memory.
 */
export function generateDepthMap(image: Buffer): Promise<DepthMapImage> {
  return enqueue(async () => {
    const startedAt = performance.now()
    const result = await estimate(image)
    logger.debug('depth map generated', {
      width: result.width,
      height: result.height,
      bytes: result.png.length,
      ms: Math.round(performance.now() - startedAt),
    })
    return result
  })
}
