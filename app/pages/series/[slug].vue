<script setup lang="ts">
import type { SessionState } from '~/types/auth'
import type { FileMetadata, FileResponse, FileSummary } from '~/types/file'
import type { SocialLink } from '~/types/gallery'
import type { SeriesDetail } from '~/types/series'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useSiteSettingsState } from '~/composables/useSiteSettings'

function normalizeRouteParam(param: string | string[] | null | undefined): string {
  if (Array.isArray(param)) {
    return param.find((entry): entry is string => typeof entry === 'string' && entry.trim().length > 0) ?? ''
  }
  return typeof param === 'string' ? param : ''
}

function createEmptyMetadata(): FileMetadata {
  return {
    fanworkTitle: '',
    characters: [],
    location: '',
    locationName: '',
    latitude: null,
    longitude: null,
    cameraModel: '',
    lensModel: '',
    aperture: '',
    focalLength: '',
    iso: '',
    shutterSpeed: '',
    exposureBias: '',
    exposureProgram: '',
    exposureMode: '',
    meteringMode: '',
    whiteBalance: '',
    flash: '',
    colorSpace: '',
    resolutionX: '',
    resolutionY: '',
    resolutionUnit: '',
    software: '',
    captureTime: '',
    notes: '',
    fileSize: 0,
  }
}

function toFileResponseSummary(file: FileSummary): FileResponse {
  const imageUrl = file.imageUrl.trim()
  const metadata = createEmptyMetadata()
  const arthash = file.arthash?.trim()
  if (arthash) {
    metadata.arthash = arthash
  }
  const livePhotoVideoUrl = file.livePhotoVideoUrl?.trim()
  if (livePhotoVideoUrl) {
    metadata.livePhotoVideoUrl = livePhotoVideoUrl
  }
  if (file.recompose) {
    metadata.recompose = file.recompose
  }
  if (file.depthMapUrl) {
    metadata.depthMapUrl = file.depthMapUrl
    metadata.depthMapVersion = file.depthMapVersion
  }
  return {
    id: file.id,
    title: '',
    description: '',
    originalName: '',
    imageUrl,
    width: file.width,
    height: file.height,
    metadata,
    fanworkTitle: '',
    location: '',
    cameraModel: '',
    characters: [],
    genre: '',
    series: [],
    fileSize: 0,
    createdAt: '',
  }
}

definePageMeta({
  path: String.raw`/series/:slug/:section(photo)?/:id(\d+)?`,
  validate: route => {
    const slug = normalizeRouteParam(route.params.slug)
    if (!slug) {
      return false
    }
    const section = normalizeRouteParam(route.params.section)
    const id = normalizeRouteParam(route.params.id)
    if (!section) {
      return id.length === 0
    }
    if (section !== 'photo') {
      return false
    }
    return id.length > 0 && /^\d+$/.test(id)
  },
})

const { t } = useI18n()
const route = useRoute()
const runtimeConfig = useRuntimeConfig()

const pageSize = 36
const summaryIds = new Set<number>()

const slug = computed(() => normalizeRouteParam(route.params.slug))
const overlayRootPath = computed(() => `/series/${slug.value}`)
const overlayBasePath = computed(() => `/series/${slug.value}/photo`)

const { data, pending, error } = useFetch<SeriesDetail>(() => `/api/series/by-slug/${encodeURIComponent(slug.value)}`, {
  query: {
    limit: pageSize,
    offset: 0,
  },
  server: false,
  watch: [slug],
})

const { settings: siteSettingsState, load: loadSiteSettings } = useSiteSettingsState()

const files = ref<FileResponse[]>([])
const seriesDetail = ref<SeriesDetail | null>(null)
const isLoadingMore = ref(false)
const loadMoreError = ref(false)
const nextOffset = ref(0)
const hasMore = ref(false)
const loadMoreSentinel = ref<HTMLElement | null>(null)
const loadMoreObserver = ref<IntersectionObserver | null>(null)
const scrollElementRef = ref<HTMLElement | undefined>()

const siteSettings = computed(() => siteSettingsState.value)
const showHeaderInfo = computed(() => {
  const placement = siteSettings.value?.infoPlacement?.trim()
  return placement !== 'waterfall'
})
const pageHeaderTitle = computed(() => {
  const name = siteSettings.value?.name?.trim()
  if (name && name.length > 0) {
    return name
  }
  return t('home.defaultTitle')
})
const headerSocialLinks = computed<SocialLink[]>(() => {
  const links: SocialLink[] = []
  const social = siteSettings.value?.social ?? runtimeConfig.public.social

  const appendLink = (label: string, url: string | undefined, icon: string): void => {
    const trimmed = (url ?? '').trim()
    if (trimmed.length > 0) {
      links.push({ label, url: trimmed, icon })
    }
  }

  appendLink('Homepage', social?.homepage, 'jannchie-fill:home')
  appendLink('GitHub', social?.github, 'simple-icons:github')
  appendLink('X', social?.twitter, 'simple-icons:x')
  appendLink('Instagram', social?.instagram, 'simple-icons:instagram')
  appendLink('YouTube', social?.youtube, 'simple-icons:youtube')
  appendLink('TikTok', social?.tiktok, 'simple-icons:tiktok')
  appendLink('Bilibili', social?.bilibili, 'simple-icons:bilibili')
  appendLink('LinkedIn', social?.linkedin, 'simple-icons:linkedin')
  appendLink('Weibo', social?.weibo, 'simple-icons:sinaweibo')
  return links
})
const isLoading = computed(() => pending.value || isLoadingMore.value)
const showLoadMoreSentinel = computed(() => files.value.length > 0)
// Don't depend on `pending` here — useFetch is `server: false`, so SSR sees
// pending=false (renders the real h1/p) while client setup sees pending=true
// (renders the skeleton div/USkeleton), which is a hydration mismatch. Gate
// purely on whether the detail has resolved instead, so SSR and the first
// client paint both render the skeleton until data arrives.
const showSeriesHeaderSkeleton = computed(() => !seriesDetail.value && !error.value)
const displaySeriesTitle = computed(() => {
  const current = seriesDetail.value
  if (!current) {
    return t('series.detail.titleFallback')
  }
  if (current.slug === '__uncategorized__') {
    return t('series.special.uncategorizedTitle')
  }
  return current.title || t('series.detail.titleFallback')
})
const displaySeriesDescription = computed(() => {
  const current = seriesDetail.value
  if (!current) {
    return t('series.detail.descriptionFallback')
  }
  if (current.slug === '__uncategorized__') {
    return t('series.special.uncategorizedDescription')
  }
  return current.description || t('series.detail.descriptionFallback')
})
// The page itself shows a description only when the series has one; the
// fallback above is for search engines.
const visibleSeriesDescription = computed(() => {
  const current = seriesDetail.value
  if (!current) {
    return ''
  }
  if (current.slug === '__uncategorized__') {
    return t('series.special.uncategorizedDescription')
  }
  return current.description ?? ''
})
const pageTitle = computed(() => {
  return `${displaySeriesTitle.value} | ${t('series.detail.seoTitle')}`
})
const pageDescription = computed(() => displaySeriesDescription.value || t('series.detail.seoDescription'))
const routePhotoId = computed<number | null>(() => {
  const normalized = normalizeRouteParam(route.params.id)
  if (!normalized) {
    return null
  }
  const parsed = Number.parseInt(normalized, 10)
  if (!Number.isFinite(parsed)) {
    return null
  }
  const section = normalizeRouteParam(route.params.section)
  if (section !== 'photo') {
    return null
  }
  return parsed
})

const { data: sessionState } = useFetch<SessionState>('/api/auth/session', {
  default: () => ({ authenticated: false }),
  server: false,
})

const isAuthenticated = computed(() => sessionState.value?.authenticated ?? false)

useSeoMeta({
  title: () => pageTitle.value,
  ogTitle: () => pageTitle.value,
  description: () => pageDescription.value,
  ogDescription: () => pageDescription.value,
})

// Must come after the series useSeoMeta above — the photo overrides only
// apply when /series/:slug/photo/:id resolves, and later head entries win.
await usePhotoShareSeo()

function replaceFile(updated: FileResponse): void {
  const index = files.value.findIndex(file => file.id === updated.id)
  if (index === -1) {
    files.value = [...files.value, updated]
    return
  }
  const nextFiles = [...files.value]
  nextFiles[index] = updated
  files.value = nextFiles
}

function mergeSummaryFiles(nextBatch: FileSummary[]): void {
  if (nextBatch.length === 0) {
    return
  }
  const existingIds = new Set(files.value.map(file => file.id))
  const unique = nextBatch.filter(file => !existingIds.has(file.id))
  if (unique.length === 0) {
    return
  }
  for (const file of unique) {
    summaryIds.add(file.id)
  }
  files.value = [...files.value, ...unique.map(file => toFileResponseSummary(file))]
}

function syncInitialFiles(payload: SeriesDetail | null): void {
  summaryIds.clear()
  const entries = payload?.files ?? []
  for (const item of entries) {
    summaryIds.add(item.id)
  }
  files.value = entries.map(file => toFileResponseSummary(file))
  nextOffset.value = entries.length
  hasMore.value = entries.length >= pageSize
  loadMoreError.value = false
}

async function ensureRouteFile(): Promise<void> {
  const targetId = routePhotoId.value
  if (!targetId) {
    return
  }
  const existing = files.value.find(file => file.id === targetId)
  if (existing && !summaryIds.has(targetId)) {
    return
  }
  try {
    const file = await $fetch<FileResponse>(`/api/files/${targetId}`)
    summaryIds.delete(file.id)
    replaceFile(file)
  } catch {
    // Ignore missing route data.
  }
}

function setupLoadMoreObserver(): void {
  if (globalThis.window === undefined || !('IntersectionObserver' in globalThis)) {
    return
  }
  if (!loadMoreSentinel.value) {
    return
  }
  loadMoreObserver.value?.disconnect()
  loadMoreObserver.value = new IntersectionObserver(
    entries => {
      if (entries.some(entry => entry.isIntersecting)) {
        void loadMore()
      }
    },
    {
      root: scrollElementRef.value ?? null,
      rootMargin: '600px 0px',
      threshold: 0,
    },
  )
  loadMoreObserver.value.observe(loadMoreSentinel.value)
}

function refreshLoadMoreObserver(): void {
  loadMoreObserver.value?.disconnect()
  if (!hasMore.value || !showLoadMoreSentinel.value) {
    return
  }
  setupLoadMoreObserver()
}

async function loadMore(): Promise<void> {
  if (isLoadingMore.value || pending.value || !hasMore.value || loadMoreError.value) {
    return
  }
  isLoadingMore.value = true
  try {
    const nextData = await $fetch<SeriesDetail>(`/api/series/by-slug/${encodeURIComponent(slug.value)}`, {
      query: {
        limit: pageSize,
        offset: nextOffset.value,
      },
    })
    seriesDetail.value = nextData
    if (nextData.files.length === 0) {
      hasMore.value = false
      refreshLoadMoreObserver()
      return
    }
    mergeSummaryFiles(nextData.files)
    nextOffset.value += nextData.files.length
    if (nextData.files.length < pageSize) {
      hasMore.value = false
      refreshLoadMoreObserver()
      return
    }
    await nextTick()
    refreshLoadMoreObserver()
  } catch {
    loadMoreError.value = true
  } finally {
    isLoadingMore.value = false
  }
}

function retryLoadMore(): void {
  loadMoreError.value = false
  void loadMore()
}

watch(
  data,
  async nextData => {
    seriesDetail.value = nextData ?? null
    syncInitialFiles(nextData ?? null)
    await nextTick()
    refreshLoadMoreObserver()
    void ensureRouteFile()
  },
  { immediate: true },
)

watch(
  [pending, routePhotoId],
  ([isPending, routeId]) => {
    if (isPending || !routeId) {
      return
    }
    void ensureRouteFile()
  },
  { immediate: true },
)

onMounted(() => {
  const root = document.scrollingElement ?? document.documentElement ?? document.body ?? undefined
  if (root instanceof HTMLElement) {
    scrollElementRef.value = root
  }
  void loadSiteSettings()
  refreshLoadMoreObserver()
})

onBeforeUnmount(() => {
  loadMoreObserver.value?.disconnect()
})
</script>

<template>
  <!-- Same shell as the gallery layout: quiet chrome, full-bleed photos. -->
  <div class="min-h-screen w-full bg-canvas">
    <AdminGlobalDrop :enabled="isAuthenticated" />
    <div class="mx-auto min-h-screen w-full max-w-500">
      <GalleryHeaderBar
        :title="pageHeaderTitle"
        :social-links="headerSocialLinks"
        :show-header-info="showHeaderInfo"
        :is-authenticated="isAuthenticated"
      />
      <header class="px-4 pb-4 pt-5 sm:px-6">
        <NuxtLink
          to="/series"
          class="-ml-1 inline-flex items-center gap-0.5 text-[13px] font-medium text-dimmed outline-none transition-colors hover:text-fg-highlighted focus-visible:text-fg-highlighted"
        >
          <Icon name="jannchie:chevron-left" class="h-4 w-4" />
          {{ t('series.list.title') }}
        </NuxtLink>
        <template v-if="showSeriesHeaderSkeleton">
          <div class="mt-2.5 space-y-2" aria-hidden="true">
            <USkeleton class="h-6 w-48" />
            <USkeleton class="h-4 w-80 max-w-[80vw]" />
          </div>
          <span class="sr-only">{{ t('common.loading') }}</span>
        </template>
        <template v-else>
          <h1
            class="mt-1.5 flex items-baseline gap-2.5 text-lg font-medium leading-[1.3] tracking-[-0.012em] text-highlighted"
          >
            {{ displaySeriesTitle }}
            <small
              class="num-tabular text-[13px] font-normal text-dimmed"
              :title="t('series.list.count', { count: seriesDetail?.fileCount ?? files.length })"
              >{{ seriesDetail?.fileCount ?? files.length }}</small
            >
          </h1>
          <p v-if="visibleSeriesDescription" class="mt-1 max-w-2xl text-sm leading-relaxed text-dimmed">
            {{ visibleSeriesDescription }}
          </p>
        </template>
      </header>

      <div v-if="error" class="px-4 py-4 sm:px-6">
        <UAlert color="error" variant="soft" :title="t('series.detail.loadFailed')" :description="error.message" />
      </div>

      <WaterfallGallery
        :files="files"
        :is-loading="isLoading"
        :is-authenticated="isAuthenticated"
        :site-settings="siteSettings ?? undefined"
        info-placement="header"
        :scroll-element="scrollElementRef"
        :empty-text="t('series.detail.empty')"
        :total-count="seriesDetail?.fileCount ?? null"
        :overlay-root-path="overlayRootPath"
        :overlay-base-path="overlayBasePath"
        overlay-route-param="id"
      />

      <div
        v-show="showLoadMoreSentinel"
        ref="loadMoreSentinel"
        class="flex min-h-12 items-center justify-center gap-2 py-6 text-xs text-dimmed"
        aria-live="polite"
      >
        <template v-if="isLoadingMore">
          <Icon name="jannchie:loader" class="h-4 w-4 animate-spin" />
          <span>{{ t('common.loading') }}</span>
        </template>
        <template v-else-if="loadMoreError">
          <span>{{ t('common.toast.loadFailed') }}</span>
          <UButton size="xs" variant="ghost" color="neutral" icon="jannchie:refresh" @click="retryLoadMore">
            {{ t('common.actions.retry') }}
          </UButton>
        </template>
      </div>
    </div>
    <BackToTop />
  </div>
</template>
