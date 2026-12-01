<script setup lang="ts">
/*
 * Page-level header — one compact row that sticks to the top of the
 * scrolling panel: the title and an optional count on the left, actions on
 * the right. The title is small on purpose; weight carries it, not size.
 *
 * A `toolbar` slot adds the row under it (search, filters, sort) and makes
 * both stick together.
 */
defineProps<{
  title?: string
  /** A count or other secondary fact beside the title. */
  meta?: string | number
}>()
</script>

<template>
  <div v-if="$slots.toolbar" class="page-top">
    <header class="page-header">
      <div class="flex min-w-0 items-baseline gap-2.5">
        <h1 v-if="title" class="page-title">{{ title }}</h1>
        <span v-if="meta !== undefined && meta !== ''" class="page-meta">{{ meta }}</span>
      </div>
      <div v-if="$slots.actions" class="flex flex-wrap items-center gap-1.5">
        <slot name="actions" />
      </div>
    </header>
    <div class="page-toolbar">
      <slot name="toolbar" />
    </div>
  </div>
  <header v-else class="page-header">
    <div class="flex min-w-0 items-baseline gap-2.5">
      <h1 v-if="title" class="page-title">{{ title }}</h1>
      <span v-if="meta !== undefined && meta !== ''" class="page-meta">{{ meta }}</span>
    </div>
    <div v-if="$slots.actions" class="flex flex-wrap items-center gap-1.5">
      <slot name="actions" />
    </div>
  </header>
</template>
