<script setup lang="ts">
import { computed, reactive, ref } from 'vue'

interface BackfillCommand {
  key: 'arthash' | 'exif' | 'recipe' | 'histogram' | 'orientation' | 'series'
  endpoint: string
  icon: string
}

const { t } = useI18n()
definePageMeta({
  layout: 'admin',
  middleware: 'admin-auth',
})

const toast = useToast()

const pageTitle = computed(() => t('admin.backfill.seoTitle'))
const pageDescription = computed(() => t('admin.backfill.seoDescription'))

useSeoMeta({
  title: () => pageTitle.value,
  ogTitle: () => pageTitle.value,
  description: () => pageDescription.value,
  ogDescription: () => pageDescription.value,
  robots: 'noindex, nofollow',
})

const commands = computed<BackfillCommand[]>(() => [
  { key: 'arthash', endpoint: '/api/files/backfill-arthash', icon: 'jannchie:hash' },
  { key: 'exif', endpoint: '/api/files/backfill-exif', icon: 'jannchie:camera' },
  { key: 'recipe', endpoint: '/api/files/backfill-recipe', icon: 'jannchie:sliders' },
  { key: 'histogram', endpoint: '/api/files/backfill-histogram', icon: 'jannchie:chart-bar' },
  { key: 'orientation', endpoint: '/api/files/backfill-orientation', icon: 'jannchie:aspect-ratio' },
  { key: 'series', endpoint: '/api/files/backfill-series', icon: 'jannchie:layers' },
])

const runningKey = ref<BackfillCommand['key'] | null>(null)
const results = reactive<Partial<Record<BackfillCommand['key'], string>>>({})

function formatResult(key: BackfillCommand['key'], data: Record<string, unknown>): string {
  const total = Number(data.total ?? data.totalFiles ?? 0)
  const updated = Number(data.updated ?? 0)
  const skipped = Number(data.skipped ?? 0)
  if (key === 'orientation') {
    return t('admin.backfill.result.orientation', {
      total,
      checked: Number(data.checked ?? 0),
      updated,
      failed: Number(data.failed ?? 0),
    })
  }
  if (key === 'series') {
    return t('admin.backfill.result.series', {
      totalFiles: total,
      createdSeries: Number(data.createdSeries ?? 0),
      linkedFiles: Number(data.linkedFiles ?? 0),
    })
  }
  return t('admin.backfill.result.generic', { total, updated, skipped })
}

async function run(command: BackfillCommand): Promise<void> {
  if (runningKey.value) {
    return
  }
  runningKey.value = command.key
  try {
    const data = await $fetch<Record<string, unknown>>(command.endpoint, { method: 'POST' })
    results[command.key] = formatResult(command.key, data)
    toast.add({
      title: t('admin.backfill.toast.success'),
      description: t(`admin.backfill.commands.${command.key}.title`),
      color: 'success',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : t('admin.backfill.toast.failedFallback')
    toast.add({
      title: t('admin.backfill.toast.failed'),
      description: message,
      color: 'error',
    })
  } finally {
    runningKey.value = null
  }
}
</script>

<template>
  <div class="page page--narrow">
    <UPageHeader :title="t('admin.backfill.title')" />

    <div class="page-body">
      <UAlert
        color="warning"
        variant="soft"
        icon="jannchie:alert-triangle"
        :description="t('admin.backfill.warningDescription')"
      />

      <!-- One task per row: what it does on the left, its last result and
           the run key on the right. -->
      <ul class="entry-list mt-4">
        <li v-for="command in commands" :key="command.key" class="entry-row gap-3 py-2.5">
          <span class="thumb-tile h-9 w-9 self-start text-muted">
            <Icon :name="command.icon" class="h-4 w-4" />
          </span>
          <div class="entry-row__main">
            <h2 class="text-sm font-medium text-highlighted">
              {{ t(`admin.backfill.commands.${command.key}.title`) }}
            </h2>
            <p class="text-[13px] leading-snug text-dimmed">
              {{ t(`admin.backfill.commands.${command.key}.description`) }}
            </p>
            <p v-if="results[command.key]" class="num-tabular mt-1 text-[13px] text-toned">
              {{ results[command.key] }}
            </p>
          </div>
          <UButton
            color="neutral"
            variant="soft"
            size="sm"
            icon="jannchie:play"
            class="shrink-0"
            :loading="runningKey === command.key"
            :disabled="runningKey !== null"
            @click="run(command)"
          >
            {{ runningKey === command.key ? t('admin.backfill.running') : t('admin.backfill.run') }}
          </UButton>
        </li>
      </ul>
    </div>
  </div>
</template>
