import type { StoredDepthMap } from '../../../domain/files/depth'
import { useRuntimeConfig } from '#imports'
import { fetchImageBuffer } from '../../../domain/files/backfill-io'
import { generateAndStoreDepthMap } from '../../../domain/files/depth'
import { requireAdmin } from '../../../utils/auth'
import { requireFileById } from '../../../utils/file-record'
import { requirePositiveIntRouterParam } from '../../../utils/route-params'
import { requireS3Config } from '../../../utils/s3'

/** (Re)generate a file's depth map on the server from its stored original. */
export default defineEventHandler(async (event): Promise<StoredDepthMap> => {
  requireAdmin(event)

  const id = requirePositiveIntRouterParam(event, 'id', 'Invalid file id.')
  const existing = await requireFileById(id)
  const storageConfig = requireS3Config(useRuntimeConfig(event).storage)
  const image = await fetchImageBuffer(existing.imageUrl)
  return generateAndStoreDepthMap(id, image, storageConfig)
})
