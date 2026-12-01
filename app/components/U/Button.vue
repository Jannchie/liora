<script setup lang="ts">
import { computed } from 'vue'

type Variant = 'solid' | 'soft' | 'ghost' | 'outline' | 'subtle' | 'link'
type Color = 'primary' | 'neutral' | 'error' | 'warning' | 'success' | 'info'
type Size = 'xs' | 'sm' | 'md' | 'lg'

const props = withDefaults(
  defineProps<{
    variant?: Variant
    color?: Color
    size?: Size
    icon?: string
    trailingIcon?: string
    loading?: boolean
    disabled?: boolean
    block?: boolean
    square?: boolean
    type?: 'button' | 'submit' | 'reset'
    to?: string
    /** External URL — renders an anchor. Pair with target/rel attrs as needed. */
    href?: string
    ariaLabel?: string
    ariaPressed?: boolean
  }>(),
  {
    variant: 'solid',
    color: 'primary',
    size: 'md',
    type: 'button',
  },
)

/*
 * Buttons are filled, never outlined: the fill says what a control is.
 * 32px tall by default with 8px corners and a medium-weight label.
 * `solid` is the one main action of a view (the ink); `soft`, `outline`
 * and `subtle` are the quiet filled secondary; `ghost` has no fill until
 * the pointer is on it. `aria-pressed` swaps in the chosen fill. Status
 * colours tint the label and a thin wash, never a loud block.
 */
const isDisabled = computed(() => props.disabled || props.loading)

const sizeClass = computed(() => {
  if (props.square) {
    switch (props.size) {
      case 'xs': {
        return 'h-6 w-6 text-xs'
      }
      case 'sm': {
        return 'h-7 w-7 text-[13px]'
      }
      case 'lg': {
        return 'h-10 w-10 text-sm'
      }
      default: {
        return 'h-8 w-8 text-sm'
      }
    }
  }
  switch (props.size) {
    case 'xs': {
      return 'h-6 px-2 text-xs gap-1'
    }
    case 'sm': {
      return 'h-7 px-2.5 text-[13px] gap-1.5'
    }
    case 'lg': {
      return 'h-10 px-4 text-sm gap-2'
    }
    default: {
      return 'h-8 px-3 text-sm gap-1.5'
    }
  }
})

const iconSize = computed(() => {
  switch (props.size) {
    case 'xs': {
      return 'h-3.5 w-3.5'
    }
    case 'lg': {
      return 'h-[18px] w-[18px]'
    }
    default: {
      return 'h-4 w-4'
    }
  }
})

/*
 * Per-variant colour tables. Neutral is the default voice of the chrome;
 * `primary` is the ink, so on quiet variants it reads as "full strength"
 * rather than as a hue.
 */
const TONE: Record<Color, string> = {
  primary: 'text-highlighted',
  error: 'text-error',
  warning: 'text-warning',
  success: 'text-success',
  info: 'text-info',
  neutral: 'text-dimmed hover:text-fg-highlighted',
}

const SOFT: Record<Color, string> = {
  primary: 'bg-fill text-highlighted hover:bg-fill-hover active:bg-fill-active',
  error: 'bg-error-soft text-error hover:bg-error-soft-hover',
  warning: 'bg-warning-soft text-warning hover:bg-warning-soft-hover',
  success: 'bg-success-soft text-success hover:bg-success-soft-hover',
  info: 'bg-info-soft text-info hover:bg-info-soft-hover',
  neutral: 'bg-fill text-highlighted hover:bg-fill-hover active:bg-fill-active',
}

// A status colour is never a loud block: its "solid" is the stronger wash.
const SOLID: Record<Color, string> = {
  primary: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active',
  error: 'bg-error-soft-hover text-error hover:bg-error/30',
  warning: 'bg-warning-soft-hover text-warning hover:bg-warning/30',
  success: 'bg-success-soft-hover text-success hover:bg-success/30',
  info: 'bg-info-soft-hover text-info hover:bg-info/30',
  neutral: 'bg-primary text-on-primary hover:bg-primary-hover active:bg-primary-active',
}

const PRESSED = 'bg-fill-active text-highlighted'

const variantClass = computed(() => {
  const { variant, color } = props
  if (props.ariaPressed && variant !== 'solid') {
    return PRESSED
  }
  if (variant === 'solid') {
    return SOLID[color]
  }
  if (variant === 'soft' || variant === 'outline' || variant === 'subtle') {
    return SOFT[color]
  }
  if (variant === 'ghost') {
    return `bg-transparent ${TONE[color]} hover:bg-fill-hover active:bg-fill-active`
  }
  // link
  return 'bg-transparent text-highlighted underline-offset-4 hover:underline px-0 h-auto'
})

const baseClass = computed(() => [
  'inline-flex select-none items-center justify-center whitespace-nowrap rounded-md font-medium leading-none',
  'transition-colors duration-[120ms] ease-[cubic-bezier(0.2,0,0,1)] outline-none',
  'focus-visible:shadow-[var(--ring-focus)] disabled:cursor-not-allowed disabled:opacity-45',
  'aria-disabled:pointer-events-none aria-disabled:opacity-45',
  sizeClass.value,
  variantClass.value,
  props.block ? 'w-full' : '',
  props.loading ? 'cursor-progress' : '',
])
</script>

<template>
  <NuxtLink
    v-if="to || href"
    :to="to ?? href"
    :external="href ? true : undefined"
    :aria-disabled="isDisabled ? 'true' : undefined"
    :aria-label="ariaLabel"
    :aria-pressed="ariaPressed"
    :class="baseClass"
  >
    <Icon v-if="loading" name="jannchie:loader" class="animate-spin" :class="iconSize" />
    <Icon v-else-if="icon" :name="icon" :class="iconSize" />
    <span v-if="$slots.default" class="min-w-0"><slot /></span>
    <Icon v-if="trailingIcon && !loading" :name="trailingIcon" :class="iconSize" />
  </NuxtLink>
  <button
    v-else
    :type="type"
    :disabled="isDisabled"
    :aria-label="ariaLabel"
    :aria-pressed="ariaPressed"
    :class="baseClass"
  >
    <Icon v-if="loading" name="jannchie:loader" class="animate-spin" :class="iconSize" />
    <Icon v-else-if="icon" :name="icon" :class="iconSize" />
    <span v-if="$slots.default" class="min-w-0"><slot /></span>
    <Icon v-if="trailingIcon && !loading" :name="trailingIcon" :class="iconSize" />
  </button>
</template>
