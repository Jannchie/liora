import { backfillDepthMaps } from '../server/domain/files/depth'
import { closeDb } from '../server/utils/db'
import { requireS3Config } from '../server/utils/s3'

try {
  const storageConfig = requireS3Config({
    endpoint: process.env.S3_ENDPOINT,
    bucket: process.env.S3_BUCKET,
    accessKeyId: process.env.S3_ACCESS_KEY_ID,
    secretAccessKey: process.env.S3_SECRET_ACCESS_KEY,
    publicBaseUrl: process.env.S3_PUBLIC_BASE_URL,
  })
  const summary = await backfillDepthMaps(storageConfig)
  console.log(`Backfill complete. Updated ${summary.updated}, skipped ${summary.skipped} of ${summary.total} records.`)
} catch (error) {
  console.error('Backfill failed:', error)
  process.exitCode = 1
} finally {
  await closeDb()
}
