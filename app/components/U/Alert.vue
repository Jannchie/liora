<script setup lang="ts">
import { computed } from 'vue'

type Color = 'primary' | 'error' | 'warning' | 'success' | 'info' | 'neutral'

const props = withDefaults(
  defineProps<{
    color?: Color
    variant?: 'solid' | 'soft' | 'subtle' | 'outline'
    title?: string
    description?: string
    icon?: string
    closable?: boolean
  }>(),
  {
    color: 'primary',
    variant: 'soft',
  },
)

const emit = defineEmits<{
  close: []
}>()

const defaultIcon: Record<Color, string> = {
  primary: 'jannchie:info',
  error: 'jannchie:octagon-x',
  warning: 'jannchie:alert-triangle',
  success: 'jannchie:check-circle',
  info: 'jannchie:info',
  neutral: 'jannchie:bell',
}

const iconName = computed(() => props.icon ?? defaultIcon[props.color])

/*
 * An alert is a thin wash of the status colour, no frame. The colour sits
 * on the glyph and the title only; body copy stays in the neutral ramp so
 * it remains readable.
 */
const SOLID: Record<Color, string> = {
  primary: 'bg-primary text-on-primary',
  neutral: 'bg-primary text-on-primary',
  error: 'bg-error text-white',
  warning: 'bg-warning text-white',
  success: 'bg-success text-white',
  info: 'bg-info text-white',
}

const FRAME: Record<Color, string> = {
  primary: 'bg-fill',
  neutral: 'bg-fill',
  error: 'bg-error-soft',
  warning: 'bg-warning-soft',
  success: 'bg-success-soft',
  info: 'bg-info-soft',
}

const TINT: Record<Color, string> = {
  primary: 'text-highlighted',
  neutral: 'text-highlighted',
  error: 'text-error',
  warning: 'text-warning',
  success: 'text-success',
  info: 'text-info',
}

const variantClass = computed(() =>
  props.variant === 'solid' ? SOLID[props.color] : `text-foreground ${FRAME[props.color]}`,
)
const tintClass = computed(() => (props.variant === 'solid' ? '' : TINT[props.color]))
</script>

<template>
  <div class="flex w-full items-start gap-2.5 rounded-lg px-3.5 py-3" :class="variantClass" role="alert">
    <slot name="icon">
      <Icon :name="iconName" class="mt-0.5 h-4 w-4 shrink-0" :class="tintClass" />
    </slot>
    <div class="min-w-0 flex-1 space-y-0.5">
      <p v-if="title" class="text-sm font-medium" :class="tintClass">
        {{ title }}
      </p>
      <p v-if="description" class="text-[13px] text-muted">
        {{ description }}
      </p>
      <slot />
      <div v-if="$slots.actions" class="mt-2 flex flex-wrap gap-2">
        <slot name="actions" />
      </div>
    </div>
    <button
      v-if="closable"
      type="button"
      class="shrink-0 rounded p-0.5 opacity-70 transition hover:opacity-100"
      aria-label="Dismiss"
      @click="emit('close')"
    >
      <Icon name="jannchie:x" class="h-4 w-4" />
    </button>
  </div>
</template>
