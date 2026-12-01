<script setup lang="ts">
import type { NuxtError } from '#app'
import { computed } from 'vue'

const props = defineProps<{ error: NuxtError }>()

const { t } = useI18n()

const statusCode = computed(() => props.error?.statusCode ?? 500)
const isNotFound = computed(() => statusCode.value === 404)

const title = computed(() => (isNotFound.value ? t('error.notFound.title') : t('error.generic.title')))

/*
 * A 404 is self-explanatory, so the copy stays generic and the path below
 * carries the specifics. Any other status may have a real message from the
 * server — show it rather than a stand-in.
 */
const description = computed(() => {
  if (isNotFound.value) {
    return t('error.notFound.description')
  }
  const message = props.error?.statusMessage?.trim() || props.error?.message?.trim()
  return message && message.length > 0 ? message : t('error.generic.description')
})

// NuxtError carries no path, and the error page renders outside the router's
// matched route, so read the request URL directly.
const requestUrl = useRequestURL()
const path = computed(() => requestUrl.pathname + requestUrl.search)

// i18n runs with strategy 'no_prefix', so routes need no locale prefix.
function goHome(): void {
  void clearError({ redirect: '/' })
}

function goSeries(): void {
  void clearError({ redirect: '/series' })
}
</script>

<template>
  <!--
    One panel in the middle of the app base: the status code, what went
    wrong, the path it happened on, and the two ways out.
  -->
  <div class="flex min-h-dvh w-full items-center justify-center bg-bg px-4 py-16 text-default">
    <section class="w-full max-w-md rounded-lg border border-border bg-default p-6">
      <p class="num-tabular text-[13px] font-medium text-dimmed">
        {{ statusCode }}
      </p>
      <h1 class="page-title mt-1 whitespace-normal">
        {{ title }}
      </h1>
      <p class="mt-1 text-sm leading-relaxed text-dimmed">
        {{ description }}
      </p>
      <p class="surface-sunken mt-4 truncate px-3 py-2 font-mono text-[13px] text-toned">
        {{ path }}
      </p>
      <footer class="mt-5 flex flex-wrap justify-end gap-2">
        <UButton color="neutral" variant="ghost" @click="goSeries">
          {{ t('error.actions.series') }}
        </UButton>
        <UButton color="primary" @click="goHome">
          {{ t('error.actions.home') }}
        </UButton>
      </footer>
    </section>
  </div>
</template>
