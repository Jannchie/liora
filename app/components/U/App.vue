<script setup lang="ts">
import type { ToastColor } from '~/composables/useToast'
import { useToast, useToastStore } from '~/composables/useToast'

const toastStore = useToastStore()
const toast = useToast()

const iconFor: Record<ToastColor, string> = {
  primary: 'jannchie:check-circle',
  error: 'jannchie:octagon-x',
  warning: 'jannchie:alert-triangle',
  success: 'jannchie:check-circle',
  info: 'jannchie:info',
  neutral: 'jannchie:bell',
}

const iconColorClass: Record<ToastColor, string> = {
  primary: 'text-highlighted',
  error: 'text-error',
  warning: 'text-warning',
  success: 'text-success',
  info: 'text-info',
  neutral: 'text-dimmed',
}
</script>

<template>
  <slot />
  <!--
    Teleport into Nuxt's stable `#teleports` div instead of `body` + v-if.
    Why: with `v-if="isClient"`, SSR rendered nothing while the client mounted
    a new node, so hydration matched the client's toast container against
    Nuxt's empty `<div id="teleports">` and warned about a class mismatch
    (server class was empty/"null", client wanted the toast container class).
    Teleporting to `#teleports` makes SSR and client both render the toast
    container inside that stable target.
  -->
  <Teleport to="#teleports">
    <div
      class="pointer-events-none fixed inset-x-0 bottom-0 z-[9999] flex flex-col items-center gap-2 px-4 pb-4 sm:bottom-4 sm:left-auto sm:right-4 sm:items-end sm:px-0"
    >
      <TransitionGroup
        enter-active-class="transition duration-200 ease-out"
        enter-from-class="opacity-0 translate-y-2"
        enter-to-class="opacity-100 translate-y-0"
        leave-active-class="transition duration-150 ease-in"
        leave-from-class="opacity-100"
        leave-to-class="opacity-0 translate-y-1"
      >
        <div
          v-for="item in toastStore.items"
          :key="item.id"
          class="pointer-events-auto flex w-full max-w-sm items-start gap-2.5 rounded-lg border border-border-strong bg-pop px-3 py-2.5 shadow-md"
          role="status"
        >
          <Icon :name="iconFor[item.color]" class="mt-0.5 h-4 w-4 shrink-0" :class="iconColorClass[item.color]" />
          <div class="min-w-0 flex-1 space-y-0.5">
            <p class="text-[13px] font-medium leading-snug text-highlighted">
              {{ item.title }}
            </p>
            <p v-if="item.description" class="text-xs text-dimmed">
              {{ item.description }}
            </p>
          </div>
          <button
            type="button"
            class="shrink-0 rounded-sm p-0.5 text-dimmed outline-none transition-colors hover:bg-fill-hover hover:text-fg-highlighted focus-visible:shadow-[var(--ring-focus)]"
            aria-label="Dismiss"
            @click="toast.remove(item.id)"
          >
            <Icon name="jannchie:x" class="h-3.5 w-3.5" />
          </button>
        </div>
      </TransitionGroup>
    </div>
  </Teleport>
</template>
