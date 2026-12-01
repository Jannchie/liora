<script setup lang="ts">
/*
 * Admin navigation below `lg`, where there is no sidebar: a tab bar under
 * the page. It holds the destinations used on a phone; the rest (and the
 * things that are not pages: the public site, theme, language, sign out)
 * open from the last tab as a sheet above the bar.
 */
import { onClickOutside, onKeyStroke } from '@vueuse/core'
import { computed, ref, useId, watch } from 'vue'

const { t } = useI18n()
const { items, isActive } = useAdminNavItems()
const { loggingOut, logout } = useAdminLogout()

// Occasional maintenance: not worth a permanent tab on a phone.
const SHEET_ONLY = new Set(['/admin/backfill'])

const tabItems = computed(() => items.value.filter(item => !SHEET_ONLY.has(item.to)))
const sheetItems = computed(() => items.value.filter(item => SHEET_ONLY.has(item.to)))
const sheetHoldsCurrent = computed(() => sheetItems.value.some(item => isActive(item.to)))

const sheetOpen = ref(false)
const sheetId = useId()
const rootRef = ref<HTMLElement | null>(null)

function closeSheet(): void {
  sheetOpen.value = false
}

const route = useRouter().currentRoute
watch(() => route.value.fullPath, closeSheet)
onKeyStroke('Escape', closeSheet)
// The language select teleports its listbox to <body>: picking an option
// must not count as leaving the sheet.
onClickOutside(rootRef, closeSheet, { ignore: ['[role="listbox"]'] })
</script>

<template>
  <div
    ref="rootRef"
    class="relative z-30 min-w-0 rounded-t-[14px] bg-pop pb-safe shadow-[0_0_0_1px_var(--color-border)]"
  >
    <Transition
      enter-active-class="transition duration-[160ms]"
      enter-from-class="translate-y-1 opacity-0"
      leave-active-class="transition duration-[120ms]"
      leave-to-class="translate-y-1 opacity-0"
    >
      <div
        v-if="sheetOpen"
        :id="sheetId"
        class="field-popover absolute inset-x-2 bottom-full mb-2 flex flex-col gap-px p-1.5"
      >
        <NuxtLink
          v-for="item in sheetItems"
          :key="item.to"
          :to="item.to"
          class="nav-item h-10"
          :aria-current="isActive(item.to) ? 'page' : undefined"
        >
          <Icon :name="item.icon" class="h-4 w-4 shrink-0" />
          <span class="nav-item__label">{{ item.label }}</span>
        </NuxtLink>
        <NuxtLink to="/" class="nav-item h-10">
          <Icon name="jannchie:external-link" class="h-4 w-4 shrink-0" />
          <span class="nav-item__label">{{ t('admin.nav.viewFrontend') }}</span>
        </NuxtLink>
        <div class="mt-1 flex items-center gap-1 border-t border-border pt-1.5">
          <UThemeToggle class="h-10 w-10" />
          <LanguageSwitcher size="lg" class="min-w-0 flex-1" />
          <UButton
            variant="ghost"
            color="neutral"
            size="lg"
            icon="jannchie:logout"
            :loading="loggingOut"
            @click="logout"
          >
            {{ t('admin.nav.logout') }}
          </UButton>
        </div>
      </div>
    </Transition>

    <nav class="flex h-14 px-2" :aria-label="t('admin.nav.label')">
      <NuxtLink
        v-for="item in tabItems"
        :key="item.to"
        :to="item.to"
        class="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 outline-none transition-colors"
        :class="isActive(item.to) ? 'text-highlighted' : 'text-dimmed'"
        :aria-current="isActive(item.to) ? 'page' : undefined"
      >
        <!-- The current tab: its icon sits on a filled pill. -->
        <span
          class="flex h-7 w-13 items-center justify-center rounded-full transition-colors group-focus-visible:shadow-[var(--ring-focus)]"
          :class="isActive(item.to) ? 'bg-fill-active' : ''"
        >
          <Icon :name="item.icon" class="h-5 w-5" />
        </span>
        <span class="max-w-full truncate px-1 text-[11px] font-medium leading-tight">{{ item.label }}</span>
      </NuxtLink>
      <button
        type="button"
        class="group flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 outline-none transition-colors"
        :class="sheetOpen || sheetHoldsCurrent ? 'text-highlighted' : 'text-dimmed'"
        :aria-expanded="sheetOpen"
        :aria-controls="sheetId"
        @click="sheetOpen = !sheetOpen"
      >
        <span
          class="flex h-7 w-13 items-center justify-center rounded-full transition-colors group-focus-visible:shadow-[var(--ring-focus)]"
          :class="sheetOpen || sheetHoldsCurrent ? 'bg-fill-active' : ''"
        >
          <Icon :name="sheetOpen ? 'jannchie:x' : 'jannchie:menu'" class="h-5 w-5" />
        </span>
        <span class="max-w-full truncate px-1 text-[11px] font-medium leading-tight">{{
          t('common.actions.menu')
        }}</span>
      </button>
    </nav>
  </div>
</template>
