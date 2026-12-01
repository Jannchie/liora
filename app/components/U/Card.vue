<script setup lang="ts">
/*
 * Card — a filled box, no line and no shadow. Header, body and footer are
 * told apart by spacing; the fill alone sets the card off the page.
 */
defineOptions({ inheritAttrs: false })
defineProps<{
  ui?: { root?: string; header?: string; body?: string; footer?: string }
}>()
</script>

<template>
  <div class="surface-card" :class="[ui?.root, $attrs.class]">
    <header v-if="$slots.header" class="px-4 pt-3.5" :class="ui?.header">
      <slot name="header" />
    </header>
    <div class="px-4 py-3.5" :class="ui?.body">
      <slot />
    </div>
    <footer v-if="$slots.footer" class="px-4 pb-3.5" :class="ui?.footer">
      <slot name="footer" />
    </footer>
  </div>
</template>
