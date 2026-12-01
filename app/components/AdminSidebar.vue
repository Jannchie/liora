<script setup lang="ts">
/*
 * Admin sidebar — sits on the app base beside the page panel: brand,
 * destinations, and at the foot the things that are not pages (the public
 * site, theme, language, sign out). The current destination is a filled
 * block; nothing is ruled off.
 */
import { version } from '~~/package.json'

const { t } = useI18n()
const { items, isActive } = useAdminNavItems()
const { loggingOut, logout } = useAdminLogout()
</script>

<template>
  <aside class="flex min-h-0 flex-col gap-3 p-2">
    <NuxtLink
      to="/admin"
      class="flex h-10 shrink-0 items-center gap-2 rounded-md px-2.5 text-highlighted outline-none focus-visible:shadow-[var(--ring-focus)]"
    >
      <Icon name="jannchie:aperture" class="h-5 w-5 shrink-0" />
      <span class="text-[15px] font-medium tracking-[-0.015em]">Liora</span>
      <span class="num-tabular ml-auto text-xs text-subtle">v{{ version }}</span>
    </NuxtLink>

    <nav class="flex min-h-0 flex-1 flex-col gap-px overflow-y-auto" :aria-label="t('admin.nav.label')">
      <NuxtLink
        v-for="item in items"
        :key="item.to"
        :to="item.to"
        class="nav-item shrink-0"
        :aria-current="isActive(item.to) ? 'page' : undefined"
      >
        <Icon :name="item.icon" class="h-4 w-4 shrink-0" />
        <span class="nav-item__label">{{ item.label }}</span>
      </NuxtLink>
    </nav>

    <div class="flex shrink-0 flex-col gap-px">
      <NuxtLink to="/" class="nav-item">
        <Icon name="jannchie:external-link" class="h-4 w-4 shrink-0" />
        <span class="nav-item__label">{{ t('admin.nav.viewFrontend') }}</span>
      </NuxtLink>
      <div class="flex h-8 items-center gap-0.5 pl-0.5">
        <UThemeToggle />
        <LanguageSwitcher class="min-w-0 flex-1" />
        <UButton
          variant="ghost"
          color="neutral"
          size="sm"
          square
          icon="jannchie:logout"
          :loading="loggingOut"
          :aria-label="t('admin.nav.logout')"
          :title="t('admin.nav.logout')"
          @click="logout"
        />
      </div>
    </div>
  </aside>
</template>
