<script setup lang="ts">
import type { SocialLink } from '~/types/gallery'
import { onClickOutside, onKeyStroke } from '@vueuse/core'
import { ref, useId, watch } from 'vue'

withDefaults(
  defineProps<{
    title: string
    socialLinks?: SocialLink[]
    showHeaderInfo?: boolean
    isAuthenticated?: boolean
  }>(),
  {
    socialLinks: () => [],
    showHeaderInfo: true,
    isAuthenticated: false,
  },
)

const { t } = useI18n()
const route = useRoute()

/*
 * Below `sm` the row only has room for the brand and the two destinations
 * (map, admin); social links, theme and language fold into a panel that
 * drops out of the bar. The panel lives inside the sticky header, so it
 * stays attached while the page scrolls under it.
 */
const menuOpen = ref(false)
const menuId = useId()
const headerRef = ref<HTMLElement | null>(null)

function closeMenu(): void {
  menuOpen.value = false
}

watch(() => route.fullPath, closeMenu)
onKeyStroke('Escape', closeMenu)
// The language select teleports its listbox to <body>: picking an option
// must not count as leaving the panel.
onClickOutside(headerRef, closeMenu, { ignore: ['[role="listbox"]'] })

/* 40px touch targets on phones; the desktop row keeps its compact 28px size. */
const touchSquare = 'max-sm:h-10 max-sm:w-10 max-sm:gap-0 max-sm:px-0'
</script>

<template>
  <!--
    One compact 48px row, no rules: brand on the left, social links beside
    it, utilities grouped on the right. Every control is ghosted so nothing
    competes with the photographs below. The bar is frosted over the page
    ground, and a hairline appears under it only once the page has
    scrolled.
  -->
  <header
    v-if="showHeaderInfo"
    ref="headerRef"
    class="bar-frosted bar-scroll-line sticky top-0 z-30 pt-safe px-safe [--bar-ground:var(--color-canvas)]"
  >
    <div class="flex h-12 items-center gap-1 px-1 sm:gap-2 sm:px-3">
      <h1 class="flex min-w-0 max-sm:flex-1 sm:max-w-[60vw] sm:shrink-0 lg:max-w-none">
        <NuxtLink
          to="/"
          :aria-label="t('series.common.backHome')"
          class="flex h-10 min-w-0 items-center gap-2 rounded-md px-2 text-[15px] font-medium tracking-[-0.015em] text-highlighted outline-none focus-visible:shadow-[var(--ring-focus)] sm:h-8"
        >
          <Icon name="jannchie:aperture" class="h-[18px] w-[18px] shrink-0" />
          <span class="truncate">{{ title }}</span>
        </NuxtLink>
      </h1>

      <div class="flex min-w-0 flex-1 items-center gap-0.5 overflow-x-auto [scrollbar-width:none] max-sm:hidden">
        <UButton
          v-for="link in socialLinks"
          :key="link.label"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          variant="ghost"
          color="neutral"
          square
          size="sm"
          class="shrink-0"
          :icon="link.icon"
          :aria-label="link.label"
          :title="link.label"
        />
      </div>

      <div class="flex shrink-0 items-center gap-0.5 sm:gap-1">
        <UButton
          to="/map"
          color="neutral"
          variant="ghost"
          size="sm"
          icon="jannchie:map-pin"
          class="shrink-0"
          :class="touchSquare"
          :aria-label="t('mapView.title')"
        >
          <span class="max-sm:hidden">{{ t('mapView.title') }}</span>
        </UButton>
        <UButton
          v-if="isAuthenticated"
          to="/admin"
          color="neutral"
          variant="ghost"
          size="sm"
          icon="jannchie:shield-check"
          class="shrink-0"
          :class="touchSquare"
          :aria-label="t('admin.nav.label')"
        >
          <span class="max-sm:hidden">{{ t('admin.nav.label') }}</span>
        </UButton>
        <UThemeToggle class="max-sm:hidden" />
        <LanguageSwitcher class="max-sm:hidden" />
        <UButton
          color="neutral"
          variant="ghost"
          size="sm"
          square
          class="shrink-0 sm:hidden"
          :class="touchSquare"
          :icon="menuOpen ? 'jannchie:x' : 'tabler:menu-2'"
          :aria-label="t('common.actions.menu')"
          :aria-expanded="menuOpen"
          :aria-controls="menuId"
          :aria-pressed="menuOpen"
          @click="menuOpen = !menuOpen"
        />
      </div>
    </div>

    <div v-if="menuOpen" :id="menuId" class="px-2 pb-2 sm:hidden">
      <div v-if="socialLinks.length > 0" class="flex flex-wrap items-center gap-0.5">
        <UButton
          v-for="link in socialLinks"
          :key="link.label"
          :href="link.url"
          target="_blank"
          rel="noopener noreferrer"
          variant="ghost"
          color="neutral"
          square
          size="lg"
          class="shrink-0"
          :icon="link.icon"
          :aria-label="link.label"
          :title="link.label"
        />
      </div>
      <div class="flex items-center justify-between gap-2 pt-1">
        <LanguageSwitcher size="lg" />
        <UThemeToggle class="max-sm:h-10 max-sm:w-10" />
      </div>
    </div>
  </header>
  <!--
    Site info lives in the waterfall instead: the bar keeps only the
    utilities, right-aligned.
  -->
  <div v-else class="flex h-12 items-center justify-end gap-1 px-safe-offset-2 sm:px-3">
    <UButton
      to="/map"
      color="neutral"
      variant="ghost"
      size="sm"
      icon="jannchie:map-pin"
      class="shrink-0"
      :aria-label="t('mapView.title')"
    >
      <span class="max-sm:hidden">{{ t('mapView.title') }}</span>
    </UButton>
    <UButton
      v-if="isAuthenticated"
      to="/admin"
      color="neutral"
      variant="ghost"
      size="sm"
      icon="jannchie:shield-check"
      class="shrink-0"
      :aria-label="t('admin.nav.label')"
    >
      <span class="max-sm:hidden">{{ t('admin.nav.label') }}</span>
    </UButton>
    <UThemeToggle />
    <LanguageSwitcher />
  </div>
</template>
