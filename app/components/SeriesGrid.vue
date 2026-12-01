<script setup lang="ts">
import type { FileSummary } from '~/types/file'
import type { SeriesSummary } from '~/types/series'
import { computed, onMounted, reactive } from 'vue'
import { ensureArthashReady } from '~/utils/arthash'

const props = withDefaults(
  defineProps<{
    seriesList: SeriesSummary[]
    pending: boolean
    errorMessage?: string | null
    emptyText?: string
  }>(),
  {
    errorMessage: null,
    emptyText: '',
  },
)

const emit = defineEmits<{
  (event: 'retry'): void
}>()

const { t } = useI18n()

const SKELETON_COUNT = 6

const hasSeries = computed(() => props.seriesList.length > 0)
const resolvedEmptyText = computed(() => {
  if (props.emptyText && props.emptyText.trim().length > 0) {
    return props.emptyText
  }
  return t('series.list.empty')
})

function formatDate(value: string): string {
  const parsed = new Date(value)
  if (Number.isNaN(parsed.getTime())) {
    return ''
  }
  return parsed.toLocaleDateString()
}

function isUncategorized(item: SeriesSummary): boolean {
  return item.slug === '__uncategorized__'
}

function resolveTitle(item: SeriesSummary): string {
  if (isUncategorized(item)) {
    return t('series.special.uncategorizedTitle')
  }
  return item.title
}

function resolveDescription(item: SeriesSummary): string {
  if (isUncategorized(item)) {
    return t('series.special.uncategorizedDescription')
  }
  return item.description
}

function resolveCover(item: SeriesSummary): FileSummary | null {
  if (item.cover) {
    return item.cover
  }
  return (item.previews ?? [])[0] ?? null
}

function resolveCoverSrc(file: FileSummary): string {
  return (file.imageUrl ?? '').trim()
}

const loadedCovers = reactive(new Set<number>())

function markCoverLoaded(id: number): void {
  loadedCovers.add(id)
}

function isCoverLoaded(id: number): boolean {
  return loadedCovers.has(id)
}

function onCoverImageRef(id: number, element: Element | null): void {
  if (!(element instanceof HTMLImageElement)) {
    return
  }
  if (element.complete && element.naturalWidth > 0) {
    markCoverLoaded(id)
  }
}

onMounted(() => {
  void ensureArthashReady()
})
</script>

<template>
  <div v-if="errorMessage" class="px-4 py-4 sm:px-6">
    <UAlert color="error" variant="soft" :title="t('series.list.loadFailed')" :description="errorMessage">
      <template #actions>
        <UButton size="sm" color="error" variant="soft" icon="jannchie:refresh" @click="emit('retry')">
          {{ t('common.actions.retry') }}
        </UButton>
      </template>
    </UAlert>
  </div>

  <!--
    A grid of cover cards with no rules: a card is its cover and a caption,
    and takes a quiet fill under the pointer. The grid pulls out by the
    cards' padding so the covers line up with the page gutter.
  -->
  <div
    v-else-if="pending"
    class="grid grid-cols-1 gap-x-1 gap-y-2 px-2 pb-12 sm:grid-cols-2 sm:px-4 lg:grid-cols-3 2xl:grid-cols-4"
    aria-hidden="true"
  >
    <div v-for="i in SKELETON_COUNT" :key="i" class="p-2">
      <USkeleton class="aspect-[3/2] w-full rounded-md" />
      <div class="space-y-2 px-0.5 pt-3">
        <USkeleton class="h-4 w-2/3" />
        <USkeleton class="h-3 w-full" />
      </div>
    </div>
  </div>

  <div v-else-if="!hasSeries" class="empty-state py-24">
    {{ resolvedEmptyText }}
  </div>

  <ul v-else class="grid grid-cols-1 gap-x-1 gap-y-2 px-2 pb-12 sm:grid-cols-2 sm:px-4 lg:grid-cols-3 2xl:grid-cols-4">
    <li v-for="item in seriesList" :key="item.id">
      <NuxtLink
        :to="`/series/${item.slug}`"
        class="group flex h-full flex-col rounded-lg p-2 outline-none transition-colors hover:bg-fill focus-visible:bg-fill"
      >
        <div class="relative aspect-[3/2] overflow-hidden rounded-md bg-fill">
          <template v-if="resolveCover(item)">
            <img
              :ref="el => onCoverImageRef(resolveCover(item)!.id, el as Element | null)"
              :src="resolveCoverSrc(resolveCover(item)!)"
              :alt="resolveTitle(item)"
              class="absolute inset-0 h-full w-full object-cover"
              loading="lazy"
              decoding="async"
              @load="markCoverLoaded(resolveCover(item)!.id)"
            />
            <ArthashPlaceholder
              :arthash="resolveCover(item)!.arthash"
              :loaded="isCoverLoaded(resolveCover(item)!.id)"
            />
          </template>
          <div v-else class="absolute inset-0 flex items-center justify-center text-subtle">
            <Icon name="jannchie:image-off" class="h-5 w-5" :aria-label="t('series.list.noCover')" />
          </div>
        </div>

        <div class="flex flex-1 flex-col px-0.5 pb-1 pt-2.5">
          <h3 class="flex min-w-0 items-baseline gap-2">
            <span
              class="truncate text-sm font-medium"
              :class="isUncategorized(item) ? 'text-muted' : 'text-highlighted'"
              >{{ resolveTitle(item) }}</span
            >
            <small
              class="shrink-0 num-tabular text-[13px] font-normal text-dimmed"
              :title="t('series.list.count', { count: item.fileCount })"
              >{{ item.fileCount }}</small
            >
          </h3>
          <p v-if="resolveDescription(item)" class="mt-0.5 line-clamp-2 text-[13px] leading-snug text-dimmed">
            {{ resolveDescription(item) }}
          </p>
          <p v-if="formatDate(item.updatedAt)" class="mt-auto pt-1.5 num-tabular text-xs text-subtle">
            {{ formatDate(item.updatedAt) }}
          </p>
        </div>
      </NuxtLink>
    </li>
  </ul>
</template>
