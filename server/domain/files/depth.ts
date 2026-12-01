import type { S3Config } from '../../utils/s3'
import type { BackfillSummary } from './backfill-io'
import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { DEPTH_MAP_VERSION, hasCurrentDepthMap } from '../../../shared/utils/depth-map'
import { db, files } from '../../utils/db'
import { generateDepthMap } from '../../utils/depth-map'
import { logger } from '../../utils/logger'
import { uploadBufferToS3 } from '../../utils/s3'
import { fetchImageBuffer, parseMetadataObject } from './backfill-io'

export interface StoredDepthMap {
  depthMapUrl: string
  width: number
  height: number
}

function buildDepthKey(fileId: number): string {
  return `depth/${fileId}/depth-${Date.now().toString(36)}-${randomUUID()}.png`
}

/**
 * Estimate the depth of a file's original, upload it, and record it on the
 * file. The metadata is re-read right before writing, so fields edited while
 * the (slow) estimate ran are kept.
 */
export async function generateAndStoreDepthMap(
  fileId: number,
  image: Buffer,
  storageConfig: S3Config,
): Promise<StoredDepthMap> {
  const map = await generateDepthMap(image)
  const depthMapUrl = await uploadBufferToS3({
    key: buildDepthKey(fileId),
    data: map.png,
    contentType: 'image/png',
    cacheControl: 'public, max-age=31536000, immutable',
    config: storageConfig,
  })

  const [row] = await db.select({ metadata: files.metadata }).from(files).where(eq(files.id, fileId))
  if (!row) {
    throw new Error(`File #${fileId} no longer exists.`)
  }
  const metadata = parseMetadataObject(row.metadata) ?? {}
  metadata.depthMapUrl = depthMapUrl
  metadata.depthMapWidth = map.width
  metadata.depthMapHeight = map.height
  metadata.depthMapVersion = DEPTH_MAP_VERSION
  await db
    .update(files)
    .set({ metadata: JSON.stringify(metadata) })
    .where(eq(files.id, fileId))

  return { depthMapUrl, width: map.width, height: map.height }
}

/**
 * Post-upload hook: generate the depth map in the background. Runs outside the
 * upload job (and its timeout) because the first call downloads the model, and
 * a missing depth map is not an upload failure.
 */
export function scheduleDepthMap(fileId: number, image: Buffer, storageConfig: S3Config): void {
  void generateAndStoreDepthMap(fileId, image, storageConfig).catch((error: unknown) => {
    logger.warn('depth map generation failed', { fileId, error })
  })
}

/** Generate depth maps for every file without a current one (missing, or from an older pipeline). */
export async function backfillDepthMaps(storageConfig: S3Config): Promise<BackfillSummary> {
  const rows = await db.select({ id: files.id, imageUrl: files.imageUrl, metadata: files.metadata }).from(files)

  let updated = 0
  let skipped = 0
  for (const file of rows) {
    const metadata = parseMetadataObject(file.metadata)
    if (!metadata || hasCurrentDepthMap(metadata)) {
      skipped += 1
      continue
    }
    try {
      const buffer = await fetchImageBuffer(file.imageUrl)
      await generateAndStoreDepthMap(file.id, buffer, storageConfig)
      updated += 1
      logger.info(`Generated depth map for file #${file.id}`)
    } catch (error) {
      logger.warn(`Failed to generate depth map for file #${file.id}:`, { error })
      skipped += 1
    }
  }

  logger.info(`Backfill depth done. Updated ${updated}, skipped ${skipped}.`)
  return { total: rows.length, updated, skipped }
}
