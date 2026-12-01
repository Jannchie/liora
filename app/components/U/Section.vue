<script setup lang="ts">
/*
 * A block of a page: a small heading row (medium-weight title, optional
 * actions on the right), then content. Sections are told apart by the
 * space between them, not by rules.
 *
 * `panel` marks a top-level section of a page; consecutive ones keep a
 * 2rem gap. Sections nested inside a modal or a card leave it off and take
 * their spacing from the container.
 *
 * Slots:
 *   - default: section body
 *   - actions: right-aligned controls in the heading row
 */
defineProps<{
  /** Heading of the block. */
  label?: string
  /** Optional icon glyph in front of the heading. */
  icon?: string
  /** A top-level section of a page. */
  panel?: boolean
}>()
</script>

<template>
  <section :class="panel ? 'section' : ''">
    <header class="section-head">
      <h2 class="section-title">
        <Icon v-if="icon" :name="icon" class="h-4 w-4 shrink-0 text-dimmed" />
        <span>{{ label }}</span>
      </h2>
      <div v-if="$slots.actions" class="flex shrink-0 flex-wrap items-center gap-1">
        <slot name="actions" />
      </div>
    </header>
    <div v-if="$slots.default">
      <slot />
    </div>
  </section>
</template>
