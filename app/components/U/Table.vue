<script setup lang="ts" generic="Row extends object">
/*
 * Table — a list with columns. A quiet header row closed by the one
 * structural hairline, then rows without dividers: the hovered row takes
 * a rounded fill. The first and last cells carry the row's corners.
 */
import { computed } from 'vue'

interface Column<R> {
  id?: string
  header?: string
  accessorKey?: string
  accessorFn?: (row: R) => unknown
  /** Classes for this column's header and body cells (width, alignment). */
  class?: string
}

const props = withDefaults(
  defineProps<{
    columns: Column<Row>[]
    data?: Row[]
    loading?: boolean
    empty?: string
    ui?: {
      wrapper?: string
      table?: string
      thead?: string
      tbody?: string
      th?: string
      td?: string
      tr?: string
    }
  }>(),
  {
    data: () => [],
  },
)

function resolveValue(row: Row, column: Column<Row>): unknown {
  if (column.accessorFn) {
    return column.accessorFn(row)
  }
  if (column.accessorKey) {
    return (row as Record<string, unknown>)[column.accessorKey]
  }
  return undefined
}

function cellSlotName(column: Column<Row>): string {
  return `${column.id ?? column.accessorKey ?? ''}-cell`
}

function headerSlotName(column: Column<Row>): string {
  return `${column.id ?? column.accessorKey ?? ''}-header`
}

const isEmpty = computed(() => !props.loading && props.data.length === 0)
</script>

<template>
  <div class="relative" :class="ui?.wrapper">
    <table class="w-full border-separate border-spacing-0" :class="ui?.table">
      <thead :class="ui?.thead">
        <tr :class="ui?.tr">
          <th
            v-for="column in columns"
            :key="column.id ?? column.accessorKey"
            class="whitespace-nowrap border-b border-border px-3 py-2 text-left text-xs font-medium text-dimmed"
            :class="[ui?.th, column.class]"
          >
            <slot :name="headerSlotName(column)" :column="column as Column<Row>">
              {{ column.header }}
            </slot>
          </th>
        </tr>
      </thead>
      <tbody :class="ui?.tbody">
        <tr v-if="loading">
          <td :colspan="columns.length" class="py-16 text-center text-[13px] text-dimmed">
            <span class="inline-flex items-center gap-2">
              <Icon name="jannchie:loader" class="h-4 w-4 animate-spin" />
              Loading…
            </span>
          </td>
        </tr>
        <tr v-else-if="isEmpty">
          <td :colspan="columns.length" class="py-16 text-center text-[13px] text-dimmed">
            {{ empty ?? '—' }}
          </td>
        </tr>
        <tr v-for="(row, rowIndex) in data" v-else :key="rowIndex" class="group/row" :class="ui?.tr">
          <td
            v-for="column in columns"
            :key="column.id ?? column.accessorKey"
            class="px-3 py-1.5 text-sm text-foreground transition-colors first:rounded-l-md last:rounded-r-md group-hover/row:bg-fill-hover"
            :class="[ui?.td, column.class]"
          >
            <slot
              :name="cellSlotName(column)"
              :row="{ original: row, index: rowIndex }"
              :column="column as Column<Row>"
              :get-value="() => resolveValue(row, column)"
            >
              {{ resolveValue(row, column) }}
            </slot>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
