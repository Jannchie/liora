/** Ask the server to (re)generate a file's depth map from its stored original. */
async function generateDepthMap(fileId: number): Promise<void> {
  await $fetch(`/api/files/${fileId}/depth`, { method: 'POST' })
}

export function useDepthMapGeneration(): {
  generateDepthMap: (fileId: number) => Promise<void>
} {
  return { generateDepthMap }
}
