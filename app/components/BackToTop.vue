<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref } from 'vue'

const visible = ref(false)
const threshold = 600

function updateVisibility(): void {
  visible.value = window.scrollY > threshold
}

let scrollRafId: number | null = null

function handleScroll(): void {
  if (scrollRafId !== null) {
    return
  }
  scrollRafId = globalThis.requestAnimationFrame(() => {
    scrollRafId = null
    updateVisibility()
  })
}

function scrollToTop(): void {
  window.scrollTo({ top: 0, behavior: 'smooth' })
}

onMounted(() => {
  window.addEventListener('scroll', handleScroll, { passive: true })
  updateVisibility()
})

onBeforeUnmount(() => {
  window.removeEventListener('scroll', handleScroll)
  if (scrollRafId !== null) {
    globalThis.cancelAnimationFrame(scrollRafId)
    scrollRafId = null
  }
})

const { t } = useI18n()
</script>

<template>
  <!-- A floating control over the photographs: frosted like the header,
       with the line and soft shadow of a floating layer. -->
  <Transition
    enter-active-class="transition duration-200 ease-out"
    leave-active-class="transition duration-200 ease-in"
    enter-from-class="opacity-0 translate-y-2"
    enter-to-class="opacity-100 translate-y-0"
    leave-from-class="opacity-100 translate-y-0"
    leave-to-class="opacity-0 translate-y-2"
  >
    <button
      v-if="visible"
      type="button"
      class="bar-frosted fixed bottom-6 right-6 z-40 flex h-10 w-10 items-center justify-center rounded-full border border-border-strong text-muted shadow-md outline-none transition-colors [--bar-ground:var(--color-pop)] hover:text-fg-highlighted focus-visible:shadow-[var(--ring-focus)]"
      :aria-label="t('common.actions.backToTop')"
      :title="t('common.actions.backToTop')"
      @click="scrollToTop"
    >
      <Icon name="jannchie:arrow-up" class="h-[18px] w-[18px]" />
    </button>
  </Transition>
</template>
